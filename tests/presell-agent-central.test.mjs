import test from 'node:test';
import assert from 'node:assert/strict';
import { createFichaDraftLabBridge } from '../src/copy-ficha/ficha-central-lab.mjs';
import { readAgentSelection, writeAgentSelection } from '../src/copy-ficha/presell-agent-selection.mjs';
import { readPresellDeployJobs } from '../src/copy-ficha/copy-ficha-deploy.mjs';

test('modo central lê entrega e hospedagens centrais sem gravar seleção na base central', async () => {
  const calls=[];
  const delivery={id:'entrega',productName:'Produto',affiliateUrl:'https://example.com/?sub1=abc',countries:['US']};
  const jobs=[{id:'job',campaignDeliveryId:'entrega',targets:[]}];
  const request=async(path,{operations})=>{
    calls.push(path);
    if(path!=='/transaction/read') throw new Error('Gravação central inesperada');
    return {revision:1,results:operations.map(op=>{
      if(op.type==='delivery_get')return {revision:1,state:'present',value:delivery};
      if(op.type==='local_list')return {revision:1,records:[],nextOffset:null};
      if(op.input.key==='hub:presell-deploy-jobs:v1')return {revision:1,state:'present',value:JSON.stringify(jobs)};
      return {revision:1,state:'absent'};
    })};
  };
  const bridge=createFichaDraftLabBridge({request}); await bridge.open('entrega');
  const values=new Map(),browser={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};
  writeAgentSelection('entrega',{managerId:'1111111111',accounts:[{accountId:'1234567890',selected:true,url:'https://produto.example.com'}]},browser);
  assert.equal(bridge.getDelivery('entrega').affiliateUrl,delivery.affiliateUrl);
  assert.deepEqual(readPresellDeployJobs(bridge.storage),jobs);
  assert.equal(readAgentSelection('entrega',browser).byManager['1111111111'][0].selected,true);
  assert.ok(calls.every(path=>path==='/transaction/read'));
});

test('modo central persiste tarefa de hospedagem na base consultada pela próxima tela', async () => {
  const {queueAgentDeployJob}=await import('../src/copy-ficha/presell-agent-queue.mjs');
  const values=new Map(); let revision=1;
  const request=async(path,{operations})=>{
    if(path==='/transaction/read')return {revision,results:operations.map(op=>op.type==='delivery_get'?{revision,state:'present',value:{id:'entrega'}}:op.type==='local_list'?{revision,records:[],nextOffset:null}:{revision,state:values.has(op.input.key)?'present':'absent',...(values.has(op.input.key)?{value:values.get(op.input.key)}:{})})};
    assert.equal(path,'/transaction'); for(const op of operations)values.set(op.input.key,op.input.value); return {revision:++revision};
  };
  const bridge=createFichaDraftLabBridge({request});await bridge.open('entrega');
  queueAgentDeployJob({product:'Produto',campaignDeliveryId:'entrega',targets:[{ready:true,accountId:'1234567890',hpanelDomain:'example.com',publicUrl:'https://produto.example.com',sourceDirectory:'C:/produto/pag01',fingerprint:'A'.repeat(64)}]},{storage:bridge.storage,makeId:()=> 'job-central'});
  await bridge.flush();
  assert.equal(JSON.parse(values.get('hub:presell-deploy-jobs:v1'))[0].id,'job-central');
  assert.equal(readPresellDeployJobs(bridge.storage)[0].campaignDeliveryId,'entrega');
});
