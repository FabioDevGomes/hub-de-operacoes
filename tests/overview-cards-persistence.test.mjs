import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {test} from 'node:test';
import {createRoot,format} from './helpers/view-dom.mjs';

const context=vm.createContext({window:{},structuredClone});
for(const file of ['database.js','overview-domain.js','overview/cards-domain.js','overview/view.js'])vm.runInContext(await readFile(new URL('../src/'+file,import.meta.url),'utf8'),context);
const database=context.window.CampaignDatabase,domain=context.window.OverviewDomain,cards=context.window.OverviewCardsDomain,view=context.window.OverviewView;
const app=await readFile(new URL('../src/index.template.html',import.meta.url),'utf8');
const json=value=>JSON.parse(JSON.stringify(value)),timestamp='2026-10-08T15:30:00Z',field=valor=>({valor,estado:valor==null?'ausente':'confirmado'});
function capture(index,period,cost,{conversions=0,commission=0}={}){
  const date=period==='d0'?'2026-10-08':'2026-10-07',key=period==='d0'?'metricas_D_zero':'metricas_D_menos_1';
  return {identificacao_mcc:{id:index?'222-222-2222':'111-111-1111',nome:index?'MCC Nutra':'MCC E-com'},gerado_em_utc:timestamp,separacao_temporal:{D_zero:{estado:period==='d0'?'fornecido':'nao_fornecido',datas_detectadas:period==='d0'?[date]:[]},D_menos_1:{estado:period==='d1'?'fornecido':'nao_fornecido',datas_detectadas:period==='d1'?[date]:[]}},[period==='d0'?'captura_D_zero':'captura_D_menos_1']:{escopo:'all_campaigns',capturada_em:timestamp},campanhas:[{nome_campanha_exato:'Synthetic '+index,mcc_id:index?'222-222-2222':'111-111-1111',[key]:{presente:true,data:field(date),moeda:field('BRL'),custo_total:field(cost),impressoes:field(cost==null?null:2*cost),cliques_google:field(cost==null?null:1),conversoes:field(conversions),valor_conversao:field(commission),estado_campanha:field('Ativada')}}]};
}
const rowFactory=c=>['d0','d1'].flatMap(period=>{const m=c[period==='d0'?'metricas_D_zero':'metricas_D_menos_1'];return m?.presente?[{date:m.data.valor,period,cells:{B:{value:m.impressoes.valor},C:{value:m.cliques_google.valor},F:{value:m.conversoes.valor},O:{value:m.custo_total.valor},P:{value:m.valor_conversao.valor}}}]:[]});
function apply(base,manifest,computedAt=timestamp){const next=database.importManifest(base,manifest,rowFactory,{overwrite:true}).base;next.overview_cards=cards.create(next,{computedAt});return next}
function fixture(){let base=database.create();for(const index of [0,1])base=apply(base,capture(index,'d0',10+index));for(const index of [1,0])base=apply(base,capture(index,'d1',20+index));return base}
const card=(markup,name)=>markup.match(new RegExp('<section class="[^"]*'+name+'[^"]*"[^>]*>[\\s\\S]*?<\\/section>'))?.[0]||'';
function mount(base){
  const dom=createRoot(),state={totalsMode:'consolidated',sortKey:'current',sortDir:'desc',campaignStatusFilter:'active'};
  const forbidden=()=>{throw new Error('Card aggregation must not run on page load or navigation')};
  const controller=view.mount({root:dom.root,state,getSnapshot:()=>({rows:[],dates:{},d1Totals:[],referenceDate:'2026-10-08'}),getCardSnapshot:()=>cards.read(base),getCardRevision:()=>cards.read(base).revision,domain:{...domain,sumObservedMetric:forbidden,sumObservedProfit:forbidden},format,actions:{}});
  controller.render();return {...dom,state,controller};
}


test('confirmed duplicate-line projection corrects overview card totals without deleting captured MCC rows',()=>{
  const base=database.create(),manifest=capture(0,'d0',10),source=manifest.campanhas[0];
  source.metricas_D_zero.conta_id=field('111-222-3333');manifest.campanhas.push(json(source));
  base.manifesto_atual=manifest;base.atualizado_em=timestamp;base.campanhas=[{id:'single-canonical-record',nome_mcc:source.nome_campanha_exato,nome_exibicao:source.nome_campanha_exato,conta_id:'111-222-3333',status:'ativa'}];
  const original=JSON.stringify(base.manifesto_atual),before=cards.create(base,{computedAt:timestamp});
  const adjusted=database.setManifestDuplicateSuppression(base,{accountId:'111-222-3333',name:source.nome_campanha_exato,suppressed:true,now:timestamp}),after=cards.create(adjusted,{computedAt:timestamp});
  assert.equal(before.summary.d0.investment.value,20,'as duas linhas repetidas são refletidas antes da confirmação');
  assert.equal(after.summary.d0.investment.value,10,'o cartão recalculado usa somente uma ocorrência após a confirmação');
  assert.equal(after.activeCount,1,'a contagem operacional também remove a duplicidade');
  assert.equal(adjusted.manifesto_atual.campanhas.length,2,'as duas entradas originais continuam guardadas');
  assert.equal(JSON.stringify(base.manifesto_atual),original,'a projeção não altera a captura de origem');
});

test('cancelling a linked manual sale refreshes the persisted provisional count without changing MCC conversions',()=>{
  const base=fixture(),campaign=base.campanhas[0],date='2026-10-08';
  const manual=database.addProvisionalSale(base,{campanha_id:campaign.id,data:date,produto:'Synthetic product',plataforma:'Demo',valor_brl:25,pais_codigo:'US',chave_duplicidade:'synthetic-cancel-key'});
  const before=cards.create(manual.base,{computedAt:'2026-10-08T15:00:00Z'});
  assert.equal(before.pendingSaleCount,1,'resumo mostra o lançamento manual pendente antes do cancelamento');
  const cancelled=database.cancelProvisionalSale(manual.base,{id:manual.sale.id,reason:'Venda duplicada',now:'2026-10-08T16:00:00Z'});
  const after=cards.create(cancelled.base,{computedAt:'2026-10-08T16:00:00Z'});
  assert.equal(after.pendingSaleCount,0,'novo resumo persistido deixa de contar a venda provisória cancelada');
  assert.equal(cancelled.base.diario.length,manual.base.diario.length,'cancelar o lançamento não altera o Diário MCC');
  assert.equal(JSON.stringify(cancelled.base.manifesto_atual),JSON.stringify(manual.base.manifesto_atual),'cancelar o lançamento preserva a captura oficial da MCC');
});

test('the billing cancellation adapter saves its linked source, billing row, audit and cards atomically',()=>{
  assert.match(app,/async function cancelBillingSale\([\s\S]*?sourceSale[\s\S]*?CampaignDatabase\.cancelProvisionalSale[\s\S]*?refreshOverviewCardsForSaleChange\(result\.base\)[\s\S]*?persistLocalBase\(\{billingSaleCancellation:\{saleId,reason:why,now\}\}\)/,
    'cancelar uma venda espelhada deve marcar a origem, recalcular cartões e passar o cancelamento à transação da base');
  assert.match(app,/billingSaleCancellation\)billingCancellation=billing\.cancelSaleToTransaction\(tx,billingSaleCancellation\.saleId,billingSaleCancellation\.reason,\{now:billingSaleCancellation\.now\}\)/,
    'a linha do Faturamento e a auditoria compartilham a transação IndexedDB que grava a base');
  assert.match(app,/announceBaseUpdated\(\{provisionalSaleIds:\[sourceSale\.id\]\}\)/,
    'outras abas recebem o ID da origem cancelada para sincronização sem reativá-la');
  assert.match(app,/async function reconcileCancelledManualSalesToBase\([\s\S]*?item\?\.source==='hub_manual_capture'[\s\S]*?item\.active===false&&item\.cancelled_at[\s\S]*?CampaignDatabase\.cancelProvisionalSale[\s\S]*?refreshOverviewCardsForSaleChange\(next\)[\s\S]*?persistLocalBase\(\)/,
    'a carga da base recupera cancelamentos antigos e persiste novamente o resumo derivado');
  assert.doesNotMatch(app,/reconcileCancelledManualSalesToBase\(\)\.then\(changed=>\{if\(changed\)render\(\)\}\)/,
    'a inicialização não recupera automaticamente cancelamentos antigos');
});






test('the real MCC write includes base and summary in one transaction without touching legacy events',async()=>{
  const html=await readFile(new URL('../src/preparador-MCC/index.html',import.meta.url),'utf8'),start=html.indexOf('    function writePanelBase('),end=html.indexOf('\n    }',start)+6;
  const sandbox=vm.createContext({PANEL_BASE_STORE:'bases',PANEL_BASE_KEY:'atual',panelClone:structuredClone});
  vm.runInContext(html.slice(start,end),sandbox);
  let count=0,written;
  const db={transaction(names,mode){count++;assert.deepEqual([...names],['bases']);assert.equal(mode,'readwrite');const tx={objectStore(name){assert.equal(name,'bases');return{put(base,key){written=base;assert.equal(key,'atual')}}}};queueMicrotask(()=>tx.oncomplete());return tx}};
  const base=fixture();base.event_log=[{event_id:'legacy-event',tipo:'preserved'}];await sandbox.writePanelBase(db,base);
  assert.equal(count,1);assert.deepEqual(json(written.overview_cards),json(base.overview_cards));assert.deepEqual(json(written.event_log),json(base.event_log));
});
