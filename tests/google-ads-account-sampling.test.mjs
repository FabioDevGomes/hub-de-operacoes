import {test} from 'node:test';
import assert from 'node:assert/strict';
import {samplingPlan} from '../src/google-ads/google-ads-account-sampling.mjs';
const item=(account, name, cpa, state='pending', extra={})=>({state,payload:{managerCustomerId:'m',customerId:account,campaignName:name,targetCpa:cpa,finalUrl:'https://example.test',...extra},previewResult:state==='previewed'?{campaign_name:name}:null});
test('seleciona uma variação por conta sem classificar as demais como validadas',()=>{
  const entries=[item('1','a','10'),item('1','b','20'),item('2','c','10'),item('2','d','20')];
  assert.deepEqual(samplingPlan(entries).representatives,[0,2]);
  assert.equal(entries[1].state,'pending');
});
test('reaproveita validação atual e detecta mudança de copy',()=>{
  const entries=[item('1','a','10','previewed'),item('1','b','20'),item('1','c','30','pending',{headlines:['alterado']})];
  assert.deepEqual(samplingPlan(entries).representatives,[2]);
  assert.equal(samplingPlan(entries).complete,false);
});
test('erro ou campanha existente não são validação de nova campanha',()=>{
  const entries=[item('1','a','10','existing'),item('1','b','20','preview_failed')];
  assert.deepEqual(samplingPlan(entries).representatives,[1]);
});
test('uma falha explícita continua pendente mesmo com outra campanha aprovada',()=>{
  const entries=[item('1','a','10','previewed'),item('1','b','20','preview_failed')];
  assert.deepEqual(samplingPlan(entries).representatives,[1]);
  assert.equal(samplingPlan(entries).complete,false);
});
