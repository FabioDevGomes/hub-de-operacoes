import test from 'node:test';
import assert from 'node:assert/strict';
import {queueAgentDeployJob} from '../src/copy-ficha/presell-agent-queue.mjs';
test('hospedagem guarda o tipo e não confunde versões com o mesmo identificador',()=>{
  const data=new Map();
  const storage={getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value)};
  const target={ready:true,accountId:'1234567890',hpanelDomain:'example.com',publicUrl:'https://produto.example.com',sourceDirectory:'C:/produto/pag01',fingerprint:'A'.repeat(64)};
  const input={product:'Produto',campaignDeliveryId:'delivery-1',targets:[target]};
  const options={storage,makeId:()=> 'job-1',dispatch:()=>{}};
  queueAgentDeployJob(input,options);
  assert.throws(()=>queueAgentDeployJob({...input,presellType:'robusta'},options),/identificação/);
  const robust=queueAgentDeployJob({...input,presellType:'robusta'},{...options,makeId:()=> 'job-2'});
  assert.equal(robust.presellType,'robusta');
  assert.equal(JSON.parse(data.get('hub:presell-deploy-jobs:v1')).length,2);
  assert.throws(()=>queueAgentDeployJob({...input,presellType:'outro'},options),/inválido/);
});
