import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const code=readFileSync(new URL('../src/overview/bulk-auto-performance.js',import.meta.url),'utf8');
function setup({fail=false,seed=[],visibility='visible'}={}){
  const data=new Map(seed),timers=new Map();let next=0;
  const storage={get length(){return data.size},key:i=>[...data.keys()][i]??null,getItem:k=>data.get(k)??null,setItem(k,v){if(fail)throw Error('indisponível');data.set(k,v)}};
  const window={localStorage:storage,document:{visibilityState:visibility},crypto:{randomUUID:()=> 'tab-1'},setTimeout:fn=>{timers.set(++next,fn);return next},clearTimeout:id=>timers.delete(id)};
  vm.runInNewContext(code,{window,Date,Math,Number,Set,Map,Object,JSON});
  return{api:window.HubBulkAutoPerformance,data,window,tick(){const tasks=[...timers.values()];timers.clear();for(const fn of tasks)fn()}};
}
test('marcos de snapshots indicam avisos, visibilidade e término antes da sincronização',()=>{
  const f=setup();f.api.begin('b','snapshots','cpa');f.window.document.visibilityState='hidden';f.api.record('agrupar-aviso',0,{batchId:'b'});f.api.record('receber-indicador',2,{batchId:'b'});f.api.endReceived('b');
  let item=JSON.parse([...f.data.values()][0]);assert.equal(item.lifecycle.noticeCount,2);assert.equal(item.lifecycle.groupedCount,1);assert.equal(item.lifecycle.startVisibility,'visible');assert.equal(item.lifecycle.lastNoticeVisibility,'hidden');assert.equal(item.lifecycle.endVisibility,'hidden');assert.ok(item.lifecycle.endReceivedAt);assert.equal(item.lifecycle.syncState,'aguardando sincronização');assert.ok(item.savedAt);
  f.api.end('b',{syncPending:true});item=JSON.parse([...f.data.values()][0]);assert.equal(item.lifecycle.syncState,'aguardando sincronização');
});
test('exportação sinaliza ausência de término sem modificar registro histórico',()=>{
  const f=setup();f.api.begin('b','snapshots','cpa');const snapshot=JSON.parse([...f.data.values()][0]);const executor={id:'b',role:'executor',endedAt:new Date().toISOString()};f.data.set('hub:bulk-performance:v1:b:other',JSON.stringify(executor));
  const result=f.api.exportReport().items.find(item=>item.role==='snapshots');assert.equal(result.lifecycle.syncState,'sem encerramento registrado');assert.equal(JSON.parse([...f.data.values()][0]).lifecycle.syncState,snapshot.lifecycle.syncState);
});
test('término e indisponibilidade de gravação não interrompem o fluxo',()=>{
  const f=setup({fail:true});assert.equal(f.api.begin('b','snapshots','cpa'),false);assert.doesNotThrow(()=>{f.api.endReceived('b');f.api.end('b',{syncPending:true})});assert.equal(f.data.size,0);
  const g=setup();g.api.begin('b','snapshots','cpa');g.api.endReceived('b');g.api.end('b',{syncPending:false});assert.equal(JSON.parse([...g.data.values()][0]).lifecycle.syncState,'concluída');
});
test('aviso de término é registrado antes de concluir a sincronização da aba',async()=>{
  const html=readFileSync(new URL('../src/index.template.html',import.meta.url),'utf8'),line=html.split('\n').find(item=>item.includes("event.data?.type==='diary-bulk-end'"));assert.ok(line);let release,received=0,ended=0;
  const promise=new Promise(resolve=>{release=resolve}),controller={pending:true,end:()=>promise},collector={endReceived:()=>received++,end:(id,result)=>{ended++;assert.equal(result.syncPending,true)}};
  const sandbox=vm.createContext({event:{data:{type:'diary-bulk-end',batchId:'b'}},bulkDiaryRefresh:controller,HubBulkAutoPerformance:collector,Promise});
  vm.runInContext(`(function(){${line}})()`,sandbox);assert.equal(received,1);assert.equal(ended,0);release();await new Promise(resolve=>setImmediate(resolve));assert.equal(ended,1);
});
test('prévia sem execução não cria dados; lote grava resumo limitado e sem dados de campanha',()=>{
  const f=setup();assert.equal(f.data.size,0);assert.equal(f.api.begin('batch-a','executor','cpa'),true);f.api.record('gravar-diario',21,{batchId:'batch-a',campaignName:'privado',value:123});f.api.record('gravar-diario',29,{batchId:'batch-a'});f.tick();f.api.end('batch-a',{counts:{success:2}});f.tick();const out=JSON.parse([...f.data.values()][0]);assert.equal(out.status,'concluído');assert.equal(out.stages['gravar-diario'].count,2);assert.equal(out.stages['gravar-diario'].totalMs,50);assert.equal(JSON.stringify(out).includes('privado'),false);assert.equal(out.counts.success,2);
});
test('sincronização tardia entra no resumo e lote interrompido permanece identificado',()=>{
  const f=setup();f.api.begin('b','snapshots','budget');f.api.record('agrupar-aviso',0,{batchId:'b'});f.api.end('b',{interrupted:true});f.api.record('sincronizar-diario-lote',100);f.tick();const out=JSON.parse([...f.data.values()][0]);assert.equal(out.status,'interrompido');assert.equal(out.stages['sincronizar-diario-lote'].maxMs,100);
});
test('falha ou capacidade esgotada não interrompe execução e não anuncia coleta ativa',()=>{
  const broken=setup({fail:true});assert.equal(broken.api.begin('b','executor','cpa'),false);assert.equal(broken.api.isAvailable('b'),false);assert.doesNotThrow(()=>broken.api.record('gravar-diario',10,{batchId:'b'}));
  const full=setup({seed:Array.from({length:100},(_,i)=>['hub:bulk-performance:v1:'+i,'{}'])});assert.equal(full.api.begin('b','executor','cpa'),false);assert.equal(full.data.size,100);
});
test('dois lotes concorrentes não atribuem sincronização ambígua a um lote errado',()=>{
  const f=setup();f.api.begin('a','snapshots','cpa');f.api.begin('b','snapshots','budget');f.api.record('sincronizar-diario-lote',100);f.tick();for(const text of f.data.values())assert.equal(JSON.parse(text).stages['sincronizar-diario-lote'],undefined);
});
test('diagnóstico de lote combinado informa tipo, contagens por campanha e interrupção',()=>{
  const f=setup();f.api.begin('combined-a','executor','combined');f.api.end('combined-a',{counts:{processed:3,success:1,warning:1,uncertain:1,not_run:2,changed:0}});f.tick();
  const out=JSON.parse([...f.data.values()][0]);assert.equal(out.kind,'combined');assert.equal(out.countsUnit,'campanhas');assert.equal(out.status,'interrompido');
  assert.deepEqual(out.counts,{success:1,warning:1,failed:0,uncertain:1,not_run:2,confirmation_required:0,processed:3,changed:0});
  const second=setup();second.api.begin('combined-b','executor','combined');second.api.end('combined-b',{counts:{processed:1,success:1}});second.tick();assert.equal(JSON.parse([...second.data.values()][0]).status,'concluído');
  for(const key of ['warning','failed','changed','not_run']){const interrupted=setup();interrupted.api.begin('combined-c','executor','combined');interrupted.api.end('combined-c',{counts:{processed:1,[key]:1}});interrupted.tick();assert.equal(JSON.parse([...interrupted.data.values()][0]).status,'interrompido')}
});
test('a Visão geral entrega ao diagnóstico os resultados do lote combinado',()=>{
  const source=readFileSync(new URL('../src/overview/view.js',import.meta.url),'utf8');
  const begin=source.indexOf('async function executeCombinedBulkAdjustments('),end=source.indexOf('const safeCpaRejectionCodes=',begin);assert.ok(begin>=0&&end>begin);
  const combined=source.slice(begin,end);assert.match(combined,/publishBulkDiaryStart\?\.\(batchId,'combined'\)/);assert.match(combined,/counts:module\.summarizeCombinedBatch\(execution\.outcomes,execution\.finished\)/);
});
test('adaptador da gravação envia tempo da transação à coleta automática',async()=>{
  const f=setup(),html=readFileSync(new URL('../src/index.template.html',import.meta.url),'utf8'),line=html.split('\n').find(x=>x.includes('async function recordBulkAdjustmentInDiary('));assert.ok(line);f.api.begin('batch','executor','cpa');let time=0;
  const state={},sandbox={globalThis:{HubBulkAutoPerformance:f.api},performance:{now:()=>++time},state,bulkStatusGroup:{mark:()=>false},overviewBaseSessionCache:{invalidate(){}},ProductDiaryObservationStorage:{appendCpaAdjustmentEvent:async()=>({changed:true,base:{atualizado_em:'synthetic'}})},ProductDiaryObservations:{},openLocalDb(){},renderStatus(){},publishCampaignAnalysisIndicator(){},structuredClone};
  vm.createContext(sandbox);vm.runInContext(`${line}\nglobalThis.execute=recordBulkAdjustmentInDiary`,sandbox);await sandbox.globalThis.execute({batchId:'batch',requestId:'r'},'cpa');f.tick();const out=JSON.parse([...f.data.values()][0]);assert.equal(out.stages['gravar-diario'].count,1);assert.equal(out.stages['publicar-indicador'].count,1);
});
test('adaptador publica cada ajuste sem renderizar status enquanto o lote está ativo',async()=>{
  const html=readFileSync(new URL('../src/index.template.html',import.meta.url),'utf8'),line=html.split('\n').find(x=>x.includes('async function recordBulkAdjustmentInDiary('));let renders=0,published=0,marks=0;
  const state={},sandbox={globalThis:{},performance, state,bulkStatusGroup:{mark:id=>{marks++;return id==='lote'}},overviewBaseSessionCache:{invalidate(){}},ProductDiaryObservationStorage:{appendCpaAdjustmentEvent:async()=>({changed:true,base:{atualizado_em:'synthetic'}})},ProductDiaryObservations:{},openLocalDb(){},renderStatus(){renders++},publishCampaignAnalysisIndicator(){published++}};
  vm.createContext(sandbox);vm.runInContext(`${line}\nglobalThis.execute=recordBulkAdjustmentInDiary`,sandbox);
  await sandbox.globalThis.execute({batchId:'lote',requestId:'a'},'cpa');await sandbox.globalThis.execute({batchId:'lote',requestId:'b'},'cpa');assert.equal(marks,2);assert.equal(renders,0);assert.equal(published,2);
  await sandbox.globalThis.execute({requestId:'c'},'cpa');assert.equal(renders,1);assert.equal(published,3);
});
test('etapas internas do status ficam associadas ao lote sem registrar dados de campanha',()=>{
  const f=setup();f.api.begin('batch','executor','cpa');
  for(const stage of ['status-contexto','status-resumo-api','status-dom','status-operationalDatabase-manifest-projection','status-derivedContext-snapshot-index','status-api-projection-normalize'])f.api.record(stage,12,{batchId:'batch',campaignName:'privado'});
  f.api.record('status-api-projection-inventada',12,{batchId:'batch'});f.tick();
  const out=JSON.parse([...f.data.values()][0]);assert.equal(out.stages['status-contexto'].count,1);assert.equal(out.stages['status-api-projection-normalize'].totalMs,12);assert.equal(out.stages['status-api-projection-inventada'],undefined);assert.equal(JSON.stringify(out).includes('privado'),false);
});
test('renderização real do status mede contexto, resumo e DOM sem mudar seu conteúdo',()=>{
  const html=readFileSync(new URL('../src/index.template.html',import.meta.url),'utf8'),lines=html.split('\n');
  const select=prefix=>{const line=lines.find(value=>value.startsWith(prefix));assert.ok(line,prefix);return line};
  const entries=[],bar={},context={campaigns:[],salesAdjustments:new Map()},state={database:{diario:[]},googleAdsSourceMode:'manifest'};
  const sandbox={state,performance:{now:(()=>{let n=0;return()=>++n})()},derivedContext:()=>context,manifestDates:()=>({}),localBaseUpdateLabel:()=>'',CampaignDatabase:{googleAdsApiProjectionSummary:()=>({captures:0})},currentCampaignRows:()=>[],dateLabel:()=>'-',esc:x=>x,$:()=>bar,globalThis:{}};
  vm.createContext(sandbox);vm.runInContext([select('let bulkStatusPerf='),select('function measureBulkStatus('),select('function renderStatus(){'),"bulkStatusPerf={batchId:'lote',perf:{record:(...args)=>entries.push(args)}};renderStatus();bulkStatusPerf=null;renderStatus()"].join('\n'),Object.assign(sandbox,{entries}));
  assert.match(bar.innerHTML,/Histórico não carregado/);assert.deepEqual(entries.map(item=>item[0]),['status-contexto','status-resumo-api','status-dom']);assert.ok(entries.every(item=>item[2].batchId==='lote'));
});
