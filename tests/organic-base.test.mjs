import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectRobustBaseReference} from '../src/campaign-delivery/organico-domain.mjs';
const id='delivery-example', task='tarefa-'+ 'a'.repeat(32);
const good={ready:true,id_entrega:id,id_tarefa:task,tentativa:2,sourceDirectory:'base',fingerprint:'hash'};
function store(base,preview={id:task,attempt:2}) {const m=new Map();if(base!==null)m.set('hub:robust-approved-base:v1:'+id, typeof base==='string'?base:JSON.stringify(base));if(preview!==null)m.set('hub:robust-first-fdp:v1:'+id,JSON.stringify(preview));return {getItem:k=>m.get(k)??null};}
test('reconhece referência sem afirmar integridade',()=>assert.deepEqual(inspectRobustBaseReference(id,store(good)),{state:'registered',attempt:2}));
test('distingue ausência, divergência e inacessibilidade',()=>{
 assert.equal(inspectRobustBaseReference(id,store(null)).state,'missing');
 assert.equal(inspectRobustBaseReference(id,store('{')).state,'invalid');
 assert.equal(inspectRobustBaseReference(id,store({...good,id_entrega:'outra'})).state,'invalid');
 assert.equal(inspectRobustBaseReference(id,store(good,{id:task,attempt:3})).state,'changed');
 assert.equal(inspectRobustBaseReference(id,store(good,null)).state,'unverified');
 assert.equal(inspectRobustBaseReference(id,{getItem(){throw Error('denied')}}).state,'unavailable');
});
