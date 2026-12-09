import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {adjustGoogleAdsCampaignDailyBudget} from '../src/google-ads/google-ads-campaign-actions-service.mjs';

const context=vm.createContext({window:{},Intl,BigInt,Number,String});
for(const file of ['../src/product-diary/budget-adjustment-domain.js','../src/overview/bulk-adjustment-preview-domain.js'])vm.runInContext(await readFile(new URL(file,import.meta.url),'utf8'),context);
const budget=context.window.ProductDiaryBudgetAdjustmentDomain, bulk=context.window.OverviewBulkAdjustmentPreviewDomain;
test('ação em lote oferece +20% e +50%, mas não reduções desses valores',()=>{
 for(const percent of [20,50]){
  assert.equal(bulk.parseAction(`budget:increase:${percent}`).percentage,percent);
  assert.equal(bulk.parseAction(`budget:decrease:${percent}`),null);
  assert.equal(budget.createPreview({budgetAmountMicros:100000000,currencyCode:'USD'},'increase',percent).targetBudgetMicros,100000000*(1+percent/100));
  assert.equal(budget.createPreview({budgetAmountMicros:100000000,currencyCode:'USD'},'decrease',percent),null);
 }
});
test('solicitação simulada inclui o percentual e exige resposta confirmada',async()=>{
 for(const percentage of [20,50]){
  let body;const fetchImpl=async(_url,init)=>{body=JSON.parse(init.body);return new Response(JSON.stringify({ok:true,schema_version:1,operation:'adjust_campaign_daily_budget',campaign_id:'123',verified:true,previous_budget_amount_micros:'100000000',budget_amount_micros:String(100000000*(1+percentage/100)),budget_resource:'customers/2345678901/campaignBudgets/9',currency_code:'USD',percentage}),{status:200})};
  const input={managerCustomerId:'1234567890',customerId:'2345678901',campaignId:'123',expectedBudgetAmountMicros:'100000000',expectedBudgetResource:'customers/2345678901/campaignBudgets/9',expectedCurrencyCode:'USD',direction:'increase',percentage};
  const result=await adjustGoogleAdsCampaignDailyBudget(input,{fetchImpl,token:'synthetic'});assert.equal(body.percentage,percentage);assert.equal(result.verified,true);
  await assert.rejects(adjustGoogleAdsCampaignDailyBudget({...input,direction:'decrease'},{fetchImpl,token:'synthetic'}));
 }
});
