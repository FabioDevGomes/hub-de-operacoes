import test from 'node:test';
import assert from 'node:assert/strict';
import {queryPauseDiagnostics} from '../src/hub-mcp/pause-diagnostics-query.mjs';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const now=Date.parse('2026-12-06T12:00:00Z');
const events=[{eventId:'1',at:'2026-12-06T11:43:00Z',type:'start',evaluationId:'a'},{eventId:'2',at:'2026-12-06T11:44:00Z',type:'pause',evaluationId:'a'},{eventId:'3',at:'2026-12-06T11:45:00Z',type:'pause',evaluationId:'b'},{eventId:'4',at:'2026-12-06T11:46:00Z',type:'pause'}];
test('filtra por horário, avaliação e tipo sem atribuir eventos antigos',()=>{
 const result=queryPauseDiagnostics([...events,events[1]],{start_time:'2026-12-06T08:43:00-03:00',end_time:'2026-12-06T11:45:00Z',evaluation_id:'a',type:'pause'},now);
 assert.equal(result.matchedCount,1);assert.equal(result.events[0].eventId,'2');
});
test('pagina sem duplicar, limita resposta e preserva eventos originais',()=>{
 const original=JSON.stringify(events),first=queryPauseDiagnostics(events,{limit:2},now),second=queryPauseDiagnostics(events,{limit:2,offset:first.nextOffset},now);
 assert.deepEqual([...first.events,...second.events].map(e=>e.eventId),['4','3','2','1']);assert.equal(second.nextOffset,null);assert.equal(JSON.stringify(events),original);
});
test('rejeita horários sem fuso, intervalos inválidos e parâmetros inesperados',()=>{
 for(const arg of [{start_time:'2026-12-06T08:43:00'},{start_time:'2026-12-06T12:00:00Z',end_time:'2026-12-06T11:00:00Z'},{limit:101},{offset:-1},{unexpected:true}])assert.throws(()=>queryPauseDiagnostics(events,arg,now));
});
test('eventos da avaliação futura recebem o identificador apenas durante sua execução',async()=>{
 const data=new Map(),localStorage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k),key:i=>[...data.keys()][i],get length(){return data.size}};
 const context=vm.createContext({localStorage,crypto:{randomUUID:()=> 'tab'},location:{href:'http://127.0.0.1:8765/'},document:{visibilityState:'visible',hasFocus:()=>true,addEventListener(){}},addEventListener(){},URL,Date,Map,Set});
 vm.runInContext(await readFile(new URL('../src/overview/automatic-pause-diagnostics.js',import.meta.url),'utf8'),context);
 context.HubAutomaticPauseDiagnostics.setEvaluationId('evaluation-a');
 const during=context.HubAutomaticPauseDiagnostics.record('campaign-pause-api-requested',{campaign:'A'});
 const unrelated=context.HubAutomaticPauseDiagnostics.record('diary-performance',{stage:'render'});
 context.HubAutomaticPauseDiagnostics.setEvaluationId('');
 const after=context.HubAutomaticPauseDiagnostics.record('campaign-pause-api-requested',{campaign:'B'});
 assert.equal(during.evaluationId,'evaluation-a');assert.equal(unrelated.evaluationId,undefined);assert.equal(after.evaluationId,undefined);
});
