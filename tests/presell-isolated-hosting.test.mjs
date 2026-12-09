import test from 'node:test';
import assert from 'node:assert/strict';
import {saveAgentReview,markAgentReviewQueued,listAgentReviews} from '../src/copy-ficha/presell-agent-review.mjs';
import {queueAgentDeployJob} from '../src/copy-ficha/presell-agent-queue.mjs';
import {confirmManualDeployVerification,readPresellDeployJobs,countPendingDeployTargets,initialHostingUsername} from '../src/copy-ficha/copy-ficha-deploy.mjs';
import {buildGoogleAdsPresellCampaignHandoff} from '../src/google-ads/google-ads-presell-campaign-handoff.mjs';

function memory(){const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)}}
test('revisão prepara dois destinos isolados e só conclui lote após ambas validações manuais',()=>{
  const storage=memory();
  const pages=[{ready:true,accountId:'1234567890',accountName:'A',hpanelDomain:'example.com',publicUrl:'https://produto.example.com',sourceDirectory:'C:/produto/pag01',fingerprint:'A'.repeat(64)},{ready:true,accountId:'1234567891',accountName:'B',hpanelDomain:'example.net',publicUrl:'https://produto.example.net',sourceDirectory:'C:/produto/pag02',fingerprint:'B'.repeat(64)}];
  const review=saveAgentReview({product:'Produto',campaignDeliveryId:'delivery-1',targets:pages},{storage,makeId:()=> 'review-1'});
  assert.equal(listAgentReviews(storage)[0].status,'pending');
  const job=queueAgentDeployJob(review,{storage,makeId:()=>review.id,dispatch:()=>{}});
  markAgentReviewQueued(review.id,job.id,{storage});
  assert.equal(listAgentReviews(storage)[0].status,'queued');
  assert.equal(countPendingDeployTargets(readPresellDeployJobs(storage)),2);
  const key='hub:presell-deploy-jobs:v1',jobs=JSON.parse(storage.getItem(key));
  Object.assign(jobs[0].targets[0],{parentDomain:'example.com',prefix:'produto',domain:'produto.example.com',directory:'produto',username:'test-a'});
  Object.assign(jobs[0].targets[1],{parentDomain:'example.net',prefix:'produto',domain:'produto.example.net',directory:'produto',username:'test-b'});
  storage.setItem(key,JSON.stringify(jobs));
  assert.equal(buildGoogleAdsPresellCampaignHandoff(readPresellDeployJobs(storage)[0]).ok,false);
  assert.equal(confirmManualDeployVerification('review-1','1234567890',{storage}),true);
  let current=readPresellDeployJobs(storage)[0];
  assert.equal(current.status,'pending');assert.equal(countPendingDeployTargets([current]),1);
  assert.equal(current.targets[0].hasPublished,false);assert.equal(current.targets[1].status,'pending');
  assert.equal(buildGoogleAdsPresellCampaignHandoff(current).ok,false);
  assert.equal(confirmManualDeployVerification('review-1','1234567891',{storage}),true);
  current=readPresellDeployJobs(storage)[0];
  assert.equal(current.status,'complete');assert.equal(countPendingDeployTargets([current]),0);
  assert.equal(current.targets.every(x=>x.hasPublished===false),true);
  const handoff=buildGoogleAdsPresellCampaignHandoff(current);
  assert.equal(handoff.ok,true);
  assert.deepEqual(handoff.payload.targets.map(({accountId,url})=>({accountId,url})),[{accountId:'1234567890',url:'https://produto.example.com/'},{accountId:'1234567891',url:'https://produto.example.net/'}]);
});

test('conta Hostinger só é escolhida automaticamente quando o domínio tem um único site válido',()=>{
  const site=(username,status='active')=>({domain:'example.com',username,websiteType:'website',status});
  assert.equal(initialHostingUsername({},[site('a')],'example.com'),'a');
  assert.equal(initialHostingUsername({},[site('a'),site('b')],'example.com'),'');
  assert.equal(initialHostingUsername({username:'b'},[site('a'),site('b')],'example.com'),'b');
  assert.equal(initialHostingUsername({},[site('a'),site('b','disabled')],'example.com'),'a');
});
