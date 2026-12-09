import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const context=vm.createContext({setTimeout,clearTimeout});vm.runInContext(readFileSync(new URL('../src/overview/bulk-diary-refresh.js',import.meta.url),'utf8'),context);
const HubBulkDiaryRefresh=context.HubBulkDiaryRefresh,create=HubBulkDiaryRefresh.create;
function fixture(refresh){let callback;const errors=[];const controller=create({refresh,onError:e=>errors.push(e),setTimer:fn=>(callback=fn,1),clearTimer:()=>{callback=null}});return{controller,errors,tick:()=>callback?.()}}
test('agrupa alterações reconhecidas e sincroniza no fim; aviso legado não é agrupado',async()=>{
  let reads=0;const {controller:c}=fixture(async()=>{reads++});assert.equal(c.mark('unknown'),false);c.begin('batch');for(let i=0;i<8;i++)assert.equal(c.mark('batch'),true);assert.equal(reads,0);c.end('batch');await c.flush();assert.equal(reads,1);assert.equal(c.pending,false);assert.equal(c.mark('batch'),false);
});
test('navegação força atualização e nova alteração durante leitura provoca segunda leitura',async()=>{
  let reads=0,release;const first=new Promise(resolve=>{release=resolve});const {controller:c}=fixture(async()=>{reads++;if(reads===1)await first});c.begin('x');c.mark('x');const wait=c.flush();c.mark('x');release();await wait;assert.equal(reads,2);assert.equal(c.pending,false);
});
test('recupera lote sem término e mantém pendência depois de falha',async()=>{
  let reads=0,fail=true;const f=fixture(async()=>{reads++;if(fail)throw Error('unavailable')});f.controller.begin('x');f.controller.mark('x');await assert.rejects(f.controller.flush(),/unavailable/);assert.equal(f.controller.pending,true);fail=false;f.tick();await new Promise(resolve=>setImmediate(resolve));assert.equal(reads,2);assert.equal(f.controller.pending,false);
});
test('lotes simultâneos não perdem alterações',async()=>{
  let reads=0;const {controller:c}=fixture(async()=>{reads++});c.begin('a');c.begin('b');c.mark('a');c.mark('b');c.end('a');await c.flush();c.mark('b');c.end('b');await c.flush();assert.equal(reads,2);assert.equal(c.pending,false);
});
test('telas autorizadas agrupam eventos reconhecidos; demais avisos seguem o fluxo normal',()=>{
  const html=readFileSync(new URL('../src/index.template.html',import.meta.url),'utf8');
  const line=html.split('\n').find(item=>item.includes("bulkDiaryRefresh.mark(event.data.batchId)"));assert.ok(line);
  const source=`(function(){${line.trim()} return false})()`;
  for(const [view,recognized,expected] of [['product',true,true],['google-ads',true,true],['product',false,false],['totals',true,true],['time',true,true],['personal-finance',true,true],['cpa-report',true,true],['cpa-report',false,false],['tested-products',true,true],['tested-products',false,false],['control-macro',true,true],['copy-ficha',true,true],['control-macro',false,false],['copy-ficha',false,false],['time',false,false],['personal-finance',false,false],['billing',true,false]]){
    let marked=0;const sandbox=vm.createContext({state:{activeView:view},event:{data:{batchId:'x'}},bulkDiaryRefresh:{mark:()=>{marked++;return recognized}},HubBulkAutoPerformance:null});
    assert.equal(vm.runInContext(source,sandbox),expected?undefined:false);assert.equal(marked,view==='billing'?0:1);
  }
  let indicator;const sandbox=vm.createContext({state:{activeView:'totals'},event:{data:{batchId:'x',indicator:{campaignId:'a'},requestId:'r'}},bulkDiaryRefresh:{mark:()=>true},overviewController:{recordCampaignAnalysisIndicator:(value,requestId)=>{indicator=[value.campaignId,requestId]}}});
  vm.runInContext(source,sandbox);assert.deepEqual(indicator,['a','r']);
});
test('telas pessoais, CPA, Macro e Pré-sell sincronizam observações sem redesenhar formulários',async()=>{
  const html=readFileSync(new URL('../src/index.template.html',import.meta.url),'utf8'),line=html.split('\n').find(item=>item.includes('bulkDiaryRefresh=HubBulkDiaryRefresh.create('));assert.ok(line);
  for(const view of ['time','personal-finance','cpa-report','control-macro','copy-ficha']){
    let reads=0,closed=0,renders=0;const personalDraft={text:'rascunho pessoal'},state={activeView:view,database:{observacoes_diario:[{id:'anterior'}],personalDraft},controlMacroRows:['cache']};
    const db={close:()=>{closed++},transaction:(name,mode)=>{assert.equal(name,'bases');assert.equal(mode,'readonly');const tx={objectStore:()=>({get:key=>{assert.equal(key,'atual');reads++;const request={};queueMicrotask(()=>{request.result={observacoes_diario:[{id:'novo'}]};request.onsuccess();tx.oncomplete()});return request}})};return tx}};
    const sandbox=vm.createContext({state,derivedCache:{},bulkDiaryRefresh:null,HubBulkDiaryRefresh:{create},openLocalDb:async()=>db,ProductDiaryObservationMerge:{merge:(latest,local)=>[...latest,...local]},productDiaryController:{refreshAfterBatch:()=>{renders++}},overviewController:{refreshAfterBatch:()=>{renders++}},controlMacroController:{render:()=>{renders++}},renderCopyFicha:()=>{renders++},toast:()=>{throw Error('erro inesperado')},performance});
    vm.runInContext(line,sandbox);sandbox.bulkDiaryRefresh.begin('b');sandbox.bulkDiaryRefresh.mark('b');sandbox.bulkDiaryRefresh.mark('b');await sandbox.bulkDiaryRefresh.end('b');
    assert.equal(reads,1);assert.equal(closed,1);assert.equal(renders,0);assert.equal(state.database.personalDraft,personalDraft);assert.equal(state.database.observacoes_diario.length,2);
  }
});
test('sair das telas pessoais e de CPA aguarda sincronização; reabrir a mesma tela não força leitura',async()=>{
  const html=readFileSync(new URL('../src/index.template.html',import.meta.url),'utf8'),line=html.split('\n').find(item=>item.includes('beforeOpen:(next,current)=>'));assert.ok(line);
  let flushes=0;const sandbox=vm.createContext({bulkDiaryRefresh:{pending:true,flush:async()=>{flushes++}},overviewRemoteAutoCaptureRefreshPending:false});
  const before=vm.runInContext('({'+line.trim().replace(/,$/,'')+'}).beforeOpen',sandbox);
  for(const current of ['time','personal-finance']){assert.equal(before(current,current),null);await before('totals',current)}
  assert.equal(before('cpa','cpa-report'),null);await before('totals','cpa-report');
  assert.equal(before('tested','tested-products'),null);await before('totals','tested-products');
  assert.equal(before('macro','control-macro'),null);await before('totals','control-macro');
  assert.equal(before('copy','copy-ficha'),null);assert.equal(before('presell','copy-ficha'),null);await before('totals','copy-ficha');
  assert.equal(flushes,6);
});
test('lote em Produtos testados sincroniza uma vez e solicita atualização visual após a leitura',async()=>{
  const html=readFileSync(new URL('../src/index.template.html',import.meta.url),'utf8'),line=html.split('\n').find(item=>item.includes('bulkDiaryRefresh=HubBulkDiaryRefresh.create('));assert.ok(line);
  let reads=0,renders=0;const state={activeView:'tested-products',database:{observacoes_diario:[]}};
  const db={close(){},transaction:(name,mode)=>{assert.equal(name,'bases');assert.equal(mode,'readonly');const tx={objectStore:()=>({get:()=>{reads++;const request={};queueMicrotask(()=>{request.result={observacoes_diario:[{id:'novo'}]};request.onsuccess();tx.oncomplete()});return request}})};return tx}};
  const sandbox=vm.createContext({state,derivedCache:null,bulkDiaryRefresh:null,HubBulkDiaryRefresh:{create},openLocalDb:async()=>db,ProductDiaryObservationMerge:{merge:(latest)=>latest},testedProductsController:{refreshAfterBatch:()=>{renders++}},toast:()=>{throw Error('erro inesperado')},performance});
  vm.runInContext(line,sandbox);sandbox.bulkDiaryRefresh.begin('b');for(let i=0;i<6;i++)sandbox.bulkDiaryRefresh.mark('b');await sandbox.bulkDiaryRefresh.end('b');
  assert.equal(reads,1);assert.equal(renders,1);assert.equal(state.database.observacoes_diario[0].id,'novo');
});
test('o CPA apresentado continua vindo da configuração capturada, sem inferir valor de evento do Diário',()=>{
  const html=readFileSync(new URL('../src/index.template.html',import.meta.url),'utf8'),line=html.split('\n').find(item=>item.includes('function cpaDesired(c)'));assert.ok(line);
  const sandbox=vm.createContext({valueOf:value=>value?.valor??null});vm.runInContext(line+'\nglobalThis.desired=cpaDesired;',sandbox);
  const campaign={google_ads_current_configuration:{targetCpaMicros:'20000000',currencyCode:'USD'},observacoes_diario:[{eventos:[{tipo:'google_ads_cpa_adjustment',cpa_novo_micros:'25000000'}]}]};
  assert.equal(sandbox.desired(campaign).value,20);assert.equal(sandbox.desired(campaign).currency,'USD');
});
test('Visão geral adia renderização em diálogo e bloqueia execução com prévia antiga',async()=>{
  const source=readFileSync(new URL('../src/overview/view.js',import.meta.url),'utf8'),start=source.indexOf('    let batchOverviewPending='),end=source.indexOf('    function openBulkActionPreview()',start);assert.ok(start>=0&&end>start);
  let revision=0,dialogs=1,renderCount=0,executed=0,listener,messages=[],release;
  const dialog={open:true},sandbox=vm.createContext({actions:{isOverviewActive:()=>true,diaryRevision:()=>revision,synchronizeDiaryForAdjustment:()=>new Promise(resolve=>{release=resolve}),notifyGoogleAdsCampaignAction:message=>messages.push(message)},root:{querySelectorAll:()=>Array(dialogs),addEventListener:(_,fn)=>{listener=fn}},bulkActionExecution:null,renderTotals:()=>{renderCount++},$:selector=>selector==='#overviewCampaignBulkActionDialog'?dialog:{value:'cpa'},BulkAdjustmentPreview:{parseAction:()=>({kind:'cpa'})},executeBulkCpaAdjustment:async()=>{executed++},executeBulkBudgetAdjustment:async()=>{executed++}});
  vm.runInContext(source.slice(start,end)+'\nglobalThis.refresh=refreshAfterBatch;globalThis.confirm=confirmBulkWithFreshDiary;',sandbox);
  sandbox.refresh();assert.equal(renderCount,0);dialogs=0;listener();assert.equal(renderCount,1);
  const waiting=sandbox.confirm();revision=1;release();await waiting;assert.equal(executed,0);assert.match(messages[0],/Feche a prévia/);
});
test('execução real do lote CPA anuncia início, associa gravação e sempre anuncia término',async()=>{
  const source=readFileSync(new URL('../src/overview/view.js',import.meta.url),'utf8'),start=source.indexOf('async function executeBulkCpaAdjustment()'),end=source.indexOf('\n    async function executeBulkBudgetAdjustment',start);assert.ok(start>=0&&end>start);
  const sent=[],row={campaignId:'internal',googleAdsCampaignAction:{managerCustomerId:'1',customerId:'2',campaignId:'3'}},result={selection:{kind:'cpa',direction:'increase',percentage:2},eligible:[{row,input:{targetCpaMicros:100,currencyCode:'USD'},preview:{currentTargetCpaMicros:100,targetCpaMicros:102,commissionCents:1000,commissionCurrency:'USD',commissionTargetCents:1000,exchangeRate:5}}]};
  const sandbox=vm.createContext({Date,Math,String,Number,Map,Set,global:{crypto:{randomUUID:()=> 'batch-id'}},bulkActionExecution:null,bulkActionConfirming:true,$:()=>({value:'cpa'}),selectedBulkActionRows:()=>[row],BulkAdjustmentPreview:{createPreview:()=>result},renderBulkActionPreview(){},safeCpaRejectionCodes:new Set(),actions:{publishBulkDiaryStart:id=>sent.push(['start',id]),publishBulkDiaryEnd:id=>sent.push(['end',id]),adjustTargetCpa:async()=>({verified:true,targetCpaMicros:102,previousTargetCpaMicros:100,stepPercentagePoints:2}),recordCpaAdjustmentInDiary:async input=>(sent.push(['record',input.batchId]),{recorded:true})}});
  vm.runInContext(`${source.slice(start,end)}\nglobalThis.execute=executeBulkCpaAdjustment`,sandbox);await sandbox.execute();assert.deepEqual(sent,[['start','batch-id'],['record','batch-id'],['end','batch-id']]);
});
test('lote de orçamento fecha agrupamento mesmo quando a resposta é incerta',async()=>{
  const source=readFileSync(new URL('../src/overview/view.js',import.meta.url),'utf8'),start=source.indexOf('async function executeBulkBudgetAdjustment('),end=source.indexOf('\n    function cancelBulkActionConfirmation',start);assert.ok(start>=0&&end>start);
  const sent=[],row={campaignId:'a',googleAdsCampaignAction:{}},eligible=[{row,input:{budgetAmountMicros:'100',budgetResource:'resource',currencyCode:'USD'},preview:{targetBudgetMicros:'105'}}],result={selection:{kind:'budget',direction:'increase',percentage:5},eligible};
  const sandbox=vm.createContext({Date,Math,String,Number,Map,Set,global:{crypto:{randomUUID:()=> 'batch-id'}},bulkActionExecution:null,bulkActionConfirming:true,$:()=>({value:'budget'}),selectedBulkActionRows:()=>[row],BulkAdjustmentPreview:{createPreview:()=>result,pendingItems:items=>items},renderBulkActionPreview(){},actions:{publishBulkDiaryStart:id=>sent.push(['start',id]),publishBulkDiaryEnd:id=>sent.push(['end',id]),adjustDailyBudget:async()=>{throw Error('indefinido')},recordBudgetAdjustmentInDiary:async()=>({recorded:true})}});
  vm.runInContext(`${source.slice(start,end)}\nglobalThis.execute=executeBulkBudgetAdjustment`,sandbox);await sandbox.execute();assert.deepEqual(sent,[['start','batch-id'],['end','batch-id']]);
});
test('leitura geral mais antiga preserva eventos sincronizados enquanto estava em andamento',()=>{
  const html=readFileSync(new URL('../src/index.template.html',import.meta.url),'utf8'),statement=html.split('\n').find(line=>line.includes('bulkSyncPending||(bulkSyncController?.revision||0)!==bulkSyncMarker'));
  assert.ok(statement);const sandbox=vm.createContext({structuredClone});vm.runInContext(readFileSync(new URL('../src/product-diary/observation-merge.js',import.meta.url),'utf8'),sandbox);
  const row=eventos=>({campanha_id:'a',data:'2026-12-01',texto:'',revisao:0,historico:[],eventos});Object.assign(sandbox,{state:{database:{observacoes_diario:[row([{id:'novo'}])]}},base:{observacoes_diario:[row([])]},bulkSyncPending:false,bulkSyncMarker:0,bulkSyncController:{revision:1}});vm.runInContext(statement,sandbox);assert.equal(sandbox.base.observacoes_diario[0].eventos[0].id,'novo');
});
test('status do lote agrupa alterações e aguarda lotes sobrepostos',()=>{
  let calls=0;const group=HubBulkDiaryRefresh.createStatusGroup({refresh:()=>calls++});
  group.begin('a');group.begin('b');assert.equal(group.mark('a'),true);assert.equal(group.mark('a'),true);group.end('a');assert.equal(calls,0);assert.equal(group.pending,true);group.mark('b');group.end('b');assert.equal(calls,1);assert.equal(group.pending,false);assert.equal(group.mark('a'),false);
});
test('status pendente após erro é repetido sem descartar atualização',()=>{
  let calls=0,callback,errors=0;const group=HubBulkDiaryRefresh.createStatusGroup({refresh:()=>{calls++;if(calls===1)throw Error('falha')},onError:()=>errors++,setTimer:fn=>(callback=fn,1),clearTimer:()=>{}});
  group.begin('a');group.mark('a');group.end('a');assert.equal(errors,1);assert.equal(group.pending,true);callback();assert.equal(calls,2);assert.equal(group.pending,false);
});
test('lote sem alterações não atualiza status',()=>{let calls=0;const group=HubBulkDiaryRefresh.createStatusGroup({refresh:()=>calls++});group.begin('a');group.end('a');assert.equal(calls,0)});
