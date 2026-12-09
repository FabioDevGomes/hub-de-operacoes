import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareAgentWorkflow } from '../src/copy-ficha/presell-agent-workflow.mjs';
import { makeAgentAdapters } from '../src/copy-ficha/presell-agent-adapters.mjs';
import { saveAgentReview, listAgentReviews } from '../src/copy-ficha/presell-agent-review.mjs';
import { readAgentSelection, writeAgentSelection } from '../src/copy-ficha/presell-agent-selection.mjs';
function memory() { const m=new Map(); return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)}; }
test('preparação associa cada conta à Track, à página e à mesma entrega para revisão', async () => {
  const storage=memory(), requests=[];
  let planned;
  const adapters=makeAgentAdapters({
    fetchImpl:async (url,options)=>{
      const payload=JSON.parse(options.body); requests.push(url);
      if(url.endsWith('preflight')) { planned=payload; return {ok:true,json:async()=>({ready:true,affiliateLinkChecked:true,fingerprint:'hash'})}; }
      assert.equal(payload.fingerprint,'hash'); assert.deepEqual(payload.targets,planned.targets);
      return {ok:true,json:async()=>({ready:true,pages:payload.targets.map(t=>({ready:true,accountId:t.accountId,publicUrl:`https://${t.hostname}`,sourceDirectory:`C:/produto/${t.accountId}`}))})};
    },
    prepareTracking:async targets=>({targets:targets.map(t=>({hostname:t.hostname,action:'register'})),commit:async()=>planned.targets.map(t=>({accountId:t.accountId,hostname:t.hostname,productKey:t.productKey}))}),
    confirm:async()=>true,
    queue:input=>saveAgentReview(input,{storage,makeId:()=> 'review-1'}),
  });
  const targets=[{accountId:'1234567890',accountName:'A',hpanelDomain:'example.com',hostname:'https://produto.example.com',platform:'gurumedia'},{accountId:'1234567891',accountName:'B',hpanelDomain:'example.net',hostname:'https://produto.example.net',platform:'gurumedia'}];
  const result=await prepareAgentWorkflow({product:'Produto',deliveryId:'entrega-1',sourceDirectory:'C:/produto/base',affiliateUrl:'https://example.org/offer',targets},adapters);
  assert.deepEqual(requests,['/api/presell/agent-preflight','/api/presell/agent-prepare']);
  assert.deepEqual(result.pages.map(p=>p.publicUrl),['https://produto.example.com','https://produto.example.net']);
  assert.equal(listAgentReviews(storage)[0].campaignDeliveryId,'entrega-1');
  assert.equal(listAgentReviews(storage)[0].targets.length,2);
});
test('pasta da página e plataforma ficam isoladas por entrega',()=>{
  const storage=memory();
  writeAgentSelection('a',{managerId:'',accounts:[],sourceDirectory:'C:/produto/base',platform:'gurumedia'},storage);
  writeAgentSelection('b',{managerId:'',accounts:[],sourceDirectory:'C:/outro/base',platform:'clickbank'},storage);
  writeAgentSelection('a',{managerId:'',accounts:[]},storage);
  assert.equal(readAgentSelection('a',storage).sourceDirectory,'C:/produto/base');
  assert.equal(readAgentSelection('b',storage).platform,'clickbank');
});
