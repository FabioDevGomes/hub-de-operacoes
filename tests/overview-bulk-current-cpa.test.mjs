import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const context=vm.createContext({window:{},Intl,Number,String,BigInt});
for(const file of ['../src/product-diary/cpa-adjustment-domain.js','../src/overview/bulk-adjustment-preview-domain.js']){
  vm.runInContext(await readFile(new URL(file,import.meta.url),'utf8'),context);
}
const bulk=context.window.OverviewBulkAdjustmentPreviewDomain;
test('ação em lote prevê os três novos passos sobre a comissão',()=>{
  const adjustment={targetCpaMicros:27_600_000,commissionCents:4_600,commissionCurrency:'USD',currencyCode:'USD'};
  for(const [direction,step,target] of [['increase',6,30_360_000],['increase',8,31_280_000],['decrease',6,24_840_000]]){
    assert.equal(bulk.parseAction(`cpa:${direction}:${step}`).percentage,step);
    assert.equal(context.window.ProductDiaryCpaAdjustmentDomain.createPreview(adjustment,direction,step).targetCpaMicros,target);
  }
  assert.equal(bulk.parseAction('cpa:decrease:8'),null);
});
test('CPA atual é calculado sobre a comissão, inclusive após aumentos',()=>{
  const row={cpaAdjustment:{targetCpaMicros:'43400000',currencyCode:'USD',commissionCents:7000,commissionCurrency:'USD'}};
  assert.equal(bulk.currentCpaPercentage(row),62);
  row.cpaAdjustment.targetCpaMicros='44800000';
  assert.equal(bulk.currentCpaPercentage(row),64);
});
test('comissão em USD é convertida para a moeda BRL da conta',()=>{
  const row={cpaAdjustment:{targetCpaMicros:'115500000',currencyCode:'BRL',commissionCents:7000,commissionCurrency:'USD',exchangeRate:5.5}};
  assert.equal(bulk.currentCpaPercentage(row),30);
});
test('conversão em meio centavo coincide com arredondamento do servidor',()=>{
  const input={targetCpaMicros:'198440000',currencyCode:'BRL',commissionCents:9000,commissionCurrency:'USD',exchangeRate:5.6065};
  const preview=context.window.ProductDiaryCpaAdjustmentDomain.createPreview(input,'increase',4);
  assert.equal(preview.commissionTargetCents,50459);
  assert.equal(preview.targetCpaMicros,218620000);
});
test('CPA ou comissão ausentes não são mostrados como zero',()=>{
  assert.equal(bulk.currentCpaPercentage({}),null);
  assert.equal(bulk.currentCpaPercentage({cpaAdjustment:{targetCpaMicros:'1000000',currencyCode:'BRL',commissionCents:7000,commissionCurrency:'USD'}}),null);
});
test('orçamento é percentual da comissão e independe de existir CPA configurado',()=>{
  const row={bulkCommission:{commissionCents:7000,commissionCurrency:'USD'},budgetAdjustment:{budgetAmountMicros:'105000000',currencyCode:'USD'}};
  assert.equal(bulk.currentBudgetPercentage(row),150);
  row.budgetAdjustment.budgetAmountMicros='140000000';
  assert.equal(bulk.currentBudgetPercentage(row),200);
  assert.equal(bulk.currentBudgetPercentage(row,'70000000'),100);
});
test('orçamento em BRL usa a comissão convertida e exige dados válidos',()=>{
  const row={bulkCommission:{commissionCents:7000,commissionCurrency:'USD',exchangeRate:5.5},budgetAdjustment:{budgetAmountMicros:'577500000',currencyCode:'BRL'}};
  assert.equal(bulk.currentBudgetPercentage(row),150);
  delete row.bulkCommission.exchangeRate;
  assert.equal(bulk.currentBudgetPercentage(row),null);
  assert.equal(bulk.currentBudgetPercentage({}),null);
});
