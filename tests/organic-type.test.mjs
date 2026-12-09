import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectPresellType, inspectRobustBaseReference} from '../src/campaign-delivery/organico-domain.mjs';
test('interpreta somente tipos conhecidos e identifica a ausência legada',()=>{
 assert.equal(inspectPresellType({presellType:'popup'}).state,'modal');
 assert.equal(inspectPresellType({presellType:'robusta'}).state,'robusta');
 for(const item of [{}, {presellType:null}, {presellType:''}]) assert.equal(inspectPresellType(item).state,'legacy');
 assert.equal(inspectPresellType({presellType:'outro'}).state,'unknown');
 assert.equal(inspectPresellType(null).state,'unavailable');
});
test('modal e referência robusta coexistem sem gravação',()=>{
 const id='delivery-example',task='tarefa-'+ 'a'.repeat(32), values=new Map([
 ['hub:robust-approved-base:v1:'+id,JSON.stringify({ready:true,id_entrega:id,id_tarefa:task,tentativa:1,sourceDirectory:'base',fingerprint:'hash'})],
 ['hub:robust-first-fdp:v1:'+id,JSON.stringify({id:task,attempt:1})]]);
 const storage={getItem:key=>values.get(key)??null,setItem(){throw Error('escrita proibida')}};
 assert.equal(inspectPresellType({presellType:'popup'}).state,'modal');
 assert.equal(inspectRobustBaseReference(id,storage).state,'registered');
});
