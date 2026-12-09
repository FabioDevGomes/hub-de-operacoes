import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import test from 'node:test';
import {createRoot,format} from './helpers/view-dom.mjs';

const context=vm.createContext({window:{},structuredClone});
for(const file of ['database.js','overview-domain.js','overview/cards-domain.js','overview/cards-recovery.js','overview/view.js'])vm.runInContext(await readFile(new URL('../src/'+file,import.meta.url),'utf8'),context);
const {CampaignDatabase:database,OverviewDomain:domain,OverviewCardsDomain:cards,OverviewCardsRecovery:recovery,OverviewView:view}=context.window;
const json=value=>JSON.parse(JSON.stringify(value)),timestamp='2026-10-08T15:30:00Z',field=valor=>({valor,estado:'confirmado'});
function legacy(cost=21){
  const manifest={schema:'manifesto_mcc_v1',gerado_em_utc:timestamp,identificacao_mcc:{id:'111-111-1111',nome:'MCC E-com'},separacao_temporal:{D_zero:{datas_detectadas:['2026-10-08']},D_menos_1:{datas_detectadas:['2026-10-07']}},campanhas:[{nome_campanha_exato:'Synthetic recovery',mcc_id:'111-111-1111',metricas_D_zero:{presente:true,data:field('2026-10-08'),moeda:field('BRL'),custo_total:field(cost),impressoes:field(40),cliques_google:field(2),conversoes:field(0),valor_conversao:field(0),estado_campanha:field('Ativada')},metricas_D_menos_1:{presente:true,data:field('2026-10-07'),moeda:field('BRL'),custo_total:field(41),impressoes:field(80),cliques_google:field(4),conversoes:field(0),valor_conversao:field(0)}}]};
  const base=database.importManifest(database.create(),manifest,()=>[],{overwrite:true}).base;
  base.atualizado_em=timestamp;base.privateMarker={preserve:true};return base;
}
function storage(initial,{abort=false,throwOnPut=false,throwTransaction=false}={}){
  let stored=json(initial);const calls={opens:0,closes:0,writes:0,transactions:[]};
  return{calls,read:()=>stored,openDatabase:async()=>{
    calls.opens++;
    return{close(){calls.closes++},transaction(names,mode){
      calls.transactions.push({names,mode});if(throwTransaction)throw new Error('transaction failed');
      let pending,aborted=false;const request={},tx={error:null,abort(){aborted=true;queueMicrotask(()=>tx.onabort())},objectStore(){return{get(key){assert.equal(key,'atual');queueMicrotask(()=>{request.result=json(stored);request.onsuccess();if(aborted)return;if(abort){tx.error=new Error('write aborted');tx.onabort()}else{if(pending)stored=pending;tx.oncomplete()}});return request},put(base,key){assert.equal(key,'atual');calls.writes++;if(throwOnPut)throw new Error('put failed');pending=json(base)}}}};
      return tx;
    }};
  }};
}
function render(base){
  const dom=createRoot(),controller=view.mount({root:dom.root,state:{totalsMode:'consolidated'},getSnapshot:()=>({rows:[],dates:{},d1Totals:[]}),getCardSnapshot:()=>cards.read(base),getCardRevision:()=>cards.read(base).revision,domain:{...domain,sumObservedMetric(){throw new Error('view must not calculate')},sumObservedProfit(){throw new Error('view must not calculate')}},format,actions:{}});
  controller.render();return dom.get('#kpis').innerHTML;
}
test('resumo válido não é regravado e reparo não se repete na abertura seguinte',async()=>{
  const base=legacy(),db=storage(base);
  const first=await recovery.ensure({base,openDatabase:db.openDatabase});
  assert.equal(first.recovered,true);
  assert.equal(db.calls.writes,1);
  const second=await recovery.ensure({base:db.read(),openDatabase:db.openDatabase});
  assert.equal(second.recovered,false);
  assert.equal(db.calls.opens,1);
  assert.equal(db.calls.writes,1);
  assert.deepEqual(db.read().privateMarker,{preserve:true});
});
test('transaction abort, synchronous put or creation failure keeps original data and closes the connection',async()=>{
  for(const options of [{abort:true},{throwOnPut:true},{throwTransaction:true}]){
    const base=legacy(),db=storage(base,options);
    await assert.rejects(recovery.ensure({base,openDatabase:db.openDatabase}),/aborted|failed/);
    assert.deepEqual(db.read(),json(base));assert.equal(db.calls.closes,1);
  }
});
