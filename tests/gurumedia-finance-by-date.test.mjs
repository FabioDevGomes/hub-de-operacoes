import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../src/overview/gurumedia-finance-by-date.js';

test('projeta quantidades por campanha usando a mesma reconciliação',()=>{
  const key='12345678-1234-4123-8123-123456789abc';
  const projection={byCampaignId:new Map([['a',{sales:[{saleKey:key,campaignDate:'2026-11-28'}]}]])};
  const rows=globalThis.GuruMediaFinanceByDate.salesRows({campaignIds:['a','b','a'],projection,billingSales:[],payoutInBrl:()=>10,exchangeRate:5});
  assert.deepEqual(rows,[{campaignId:'a',guruMediaSalesCount:1},{campaignId:'b',guruMediaSalesCount:0}]);
});

test('índice distingue duplicidade, correção manual e venda representada no MCC',()=>{
  const key='12345678-1234-4123-8123-123456789abc';
  const projection={byCampaignId:new Map([['c',{sales:[{saleKey:key}]}]])};
  const billing=[{source:'gurumedia_postback',campaign_id:'c',external_id:`gurumedia_postback:${key}`,sale_id:key,mcc_match_aggregate_id:'mcc'}];
  const shared=globalThis.GuruMediaFinanceByDate;
  const index=shared.buildIndex(projection,billing);
  assert.ok(index.deduplicatedKeys.has(key));
  assert.ok(index.mccRepresentedSaleIdsByCampaign.get('c').has(key));
  assert.ok(shared.buildIndex(projection,[{...billing[0],manual_value_override:true}]).overriddenKeys.has(key));
});

test('reconcilia venda representada no MCC e evita duplicar postback',()=>{
  const sale={saleKey:'sale-1',campaignDate:'2026-11-28',payout:10};
  const billing={source:'gurumedia_postback',saleKey:'sale-1',sale_date:'2026-11-28'};
  const index={saleByKey:new Map([['sale-1',sale]]),overriddenKeys:new Set(),mccRepresentedSaleIdsByCampaign:new Map([['c',new Set(['sale-1'])]]),salesByCampaign:new Map([['c',[sale]]])};
  const result=globalThis.GuruMediaFinanceByDate.financeByDate({campaignId:'c',index,billingRows:[billing],saleKey:s=>s.saleKey,billingSaleKey:s=>s.saleKey,isOverridden:()=>false,payoutInBrl:s=>s.payout,exchangeRate:5});
  assert.deepEqual(result.get('2026-11-28'),{count:0,payoutCount:1,commissionBrl:10,complete:true});
});
test('venda manualmente corrigida substitui o valor do cache',()=>{
  const sale={saleKey:'sale-1',campaignDate:'2026-11-28'},billing={source:'gurumedia_postback',saleKey:'sale-1',sale_date:'2026-11-28',conversion_count:1};
  const index={saleByKey:new Map([['sale-1',sale]]),overriddenKeys:new Set(['sale-1']),mccRepresentedSaleIdsByCampaign:new Map(),salesByCampaign:new Map([['c',[sale]]])};
  const result=globalThis.GuruMediaFinanceByDate.financeByDate({campaignId:'c',index,billingRows:[billing],saleKey:s=>s.saleKey,billingSaleKey:s=>s.saleKey,isOverridden:()=>true,payoutInBrl:()=>10,aggregateBilling:()=>new Map([['c',{all:{complete:true,amount:20}}]]),exchangeRate:5});
  assert.deepEqual(result.get('2026-11-28'),{count:1,payoutCount:1,commissionBrl:20,complete:true});
});
