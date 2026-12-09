import test from 'node:test';
import assert from 'node:assert/strict';
import { queueAgentDeployJob } from '../src/copy-ficha/presell-agent-queue.mjs';
import { confirmManualDeployVerification, readPresellDeployJobs } from '../src/copy-ficha/copy-ficha-deploy.mjs';
import { buildGoogleAdsPresellCampaignHandoff } from '../src/google-ads/google-ads-presell-campaign-handoff.mjs';
function memory() { const data=new Map(); return { getItem:key=>data.get(key)||null, setItem:(key,value)=>data.set(key,value) }; }
test('página preparada e validada manualmente transfere a URL da conta para campanha', () => {
  const storage=memory();
  const job=queueAgentDeployJob({product:'Produto',campaignDeliveryId:'entrega',targets:[{ready:true,accountId:'1234567890',accountName:'Conta',hpanelDomain:'example.com',publicUrl:'https://produto.example.com',sourceDirectory:'C:/produto/pag01',fingerprint:'A'.repeat(64)}]},{storage,makeId:()=> 'agent-job'});
  const key='hub:presell-deploy-jobs:v1', stored=JSON.parse(storage.getItem(key));
  Object.assign(stored[0].targets[0],{parentDomain:'example.com',prefix:'produto',domain:'produto.example.com',directory:'produto',username:'u123'});
  storage.setItem(key,JSON.stringify(stored));
  assert.equal(buildGoogleAdsPresellCampaignHandoff(stored[0]).ok,false);
  assert.equal(confirmManualDeployVerification(job.id,'1234567890',{storage}),true);
  const handoff=buildGoogleAdsPresellCampaignHandoff(readPresellDeployJobs(storage)[0]);
  assert.equal(handoff.ok,true);
  assert.deepEqual(handoff.payload.targets,[{accountId:'1234567890',accountName:'Conta',url:'https://produto.example.com/'}]);
});
