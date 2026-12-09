import test from 'node:test';
import assert from 'node:assert/strict';
import {buildPauseStatus} from '../src/hub-mcp/pause-status.mjs';
import {callHub} from '../tools/hub_campaigns_mcp_server.mjs';
const now=Date.parse('2026-12-06T12:00:00Z');
test('resume a avaliação e captura mais recentes e a capacidade sem presumir funcionamento',()=>{
 const events=[{eventId:'1',type:'coordinated-pause-start',evaluationId:'x',at:'2026-12-06T11:40:00Z'},{eventId:'2',type:'coordinated-pause-finished',evaluationId:'x',outcome:'completed',at:'2026-12-06T11:41:00Z'},{eventId:'3',type:'capture-saved',at:'2026-12-06T11:39:00Z'}];
 const status=buildPauseStatus({events,coordination:{running:null,pending:null},storage:{localStorage:{totalCharacters:800,estimatedLimitCharacters:1000}},sources:{indexedDb:true},now});
 assert.equal(status.lastEvaluation.outcome,'completed');assert.equal(status.lastEvaluation.id,'x');assert.equal(status.lastCapture.eventId,'3');assert.equal(status.coordination.status,'livre');assert.equal(status.storage.estimatedRemainingCharacters,200);
});
test('distingue estado ausente, pendente e avaliação incerta',()=>{
 let s=buildPauseStatus({events:[],coordination:null,storage:null,sources:{indexedDb:false},now});assert.equal(s.coordination,null);assert.equal(s.lastEvaluation,null);assert.equal(s.storage,null);
 s=buildPauseStatus({events:[{type:'coordinated-pause-start',evaluationId:'a',at:'2026-12-06T11:50:00Z'}],coordination:{running:'a',phase:'mutation'},storage:null,now});assert.equal(s.coordination.status,'em andamento ou bloqueada');assert.equal(s.lastEvaluation.outcome,'started');
 s=buildPauseStatus({events:[],coordination:{running:null,pending:'b'},now});assert.equal(s.coordination.status,'pendente');
});
test('encaminha a ferramenta somente leitura pela ponte existente',async()=>{
 let body;await callHub('get_auto_pause_status',{}, {hubUrl:new URL('http://127.0.0.1:8765'),fetchImpl:async(_url,options)=>{body=JSON.parse(options.body);return{ok:true,json:async()=>({result:{}})}}});assert.deepEqual(body,{tool:'get_auto_pause_diagnostics',arguments:{mode:'pause_status'}});
});
