import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readTestedProductSalesSources, buildLocalGuruMediaSalesRows, buildLocalTestedProducts } from '../src/tested-products/local-sales-sources.mjs';

test('leitura reúne base, catálogo e cache sem alterar fontes', async () => {
  const base={campanhas:[{id:'a'}]}, catalog={aliases:{a:'A'}}, guruMedia={report:{rows:[]}}, billingSales=[{sale_id:'x'}];
  const before=JSON.stringify({base,catalog,guruMedia,billingSales});
  const result=await readTestedProductSalesSources({readBase:async()=>({base,catalog}),readGuruMedia:async()=>guruMedia,readBilling:async()=>billingSales});
  assert.deepEqual(result,{base,catalog,guruMedia,billingSales});
  assert.equal(JSON.stringify({base,catalog,guruMedia,billingSales}),before);
});
test('projeção local rejeita entradas incompletas e mantém campanha sem vendas observada',()=>{
  assert.throws(()=>buildLocalGuruMediaSalesRows({}),/insuficientes/);
  const result=buildLocalGuruMediaSalesRows({base:{campanhas:[],google_ads_api_daily_captures:[]},guruMedia:null,billingSales:[],campaignIds:['c'],accountDirectory:null,exchangeRate:5,overviewDomain:{mccNameForCampaign:()=>''}});
  assert.deepEqual(result,[{campaignId:'c',guruMediaSalesCount:0}]);
});
test('venda vinculada não é somada novamente quando a cotação mudou',()=>{
  const key='7d65a86a-9678-4ac2-a01b-26a0fa002343',campaignName='Produto 10',account='1234567890',manager='9876543210',date='2026-12-01';
  const base={campanhas:[{id:'c',nome_mcc:campaignName,conta_id:account,mcc_id:manager}],google_ads_api_daily_captures:[{captureSchemaVersion:2,customerId:account,managerCustomerId:manager,capturedAtUtc:'2026-12-05T10:00:00Z',configuration:{complete:true,campaigns:[{campaignInternalId:'c',campaignId:'42',campaignName,mappingStatus:'mapped'}]}}],diario:[{campanha_id:'c',data:date,celulas:{F:{value:1},P:{value:334.12}}}]};
  const guruMedia={report:{saleDetails:[{saleKey:key,conversionAtUtc:'2026-12-01T15:00:00Z',campaignAttribution:{status:'matched',campaignId:'42',campaignName},currency:'USD',payoutAmount:60,googleAdsStatus:'processed'}]}};
  const billingSales=[{sale_id:'s',source:'gurumedia_postback',source_ref:'gurumedia_postback:'+key,mcc_match_aggregate_id:'m',active:true},{sale_id:'m',source:'mcc_conversion_aggregate',campaign_id:'c',sale_date:date,active:false}];
  const result=buildLocalGuruMediaSalesRows({base,guruMedia,billingSales,campaignIds:['c'],accountDirectory:{accounts:[{customerId:account,timeZone:'America/Sao_Paulo'}]},exchangeRate:5.6934,overviewDomain:{mccNameForCampaign:()=>''}});
  assert.equal(result[0].guruMediaSalesCount,0);
});
test('projeção local passa fontes e ajustes ao cálculo compartilhado',()=>{
  const campaign={id:'c',nome_mcc:'Produto'}, manifest={campanhas:[{nome_campanha_exato:'Produto'}]},base={campanhas:[campaign],manifesto_atual:manifest},catalog={ajustes_testados:{produto:{values:{salesCount:7}}}};
  const context={database:base,latestSnapshots:{rows:[],dates:[]},salesAdjustments:new Map(),dailyByCampaign:new Map()};
  const campaignDatabase={normalize:x=>x,operationalProjection:x=>x,googleAdsApiOperationalProjection:x=>x};
  const overviewDomain={storedCampaignLookup:()=>()=>campaign,latestCompleteApiCampaignStatuses:()=>({statuses:new Map(),statusesByName:new Map()}),storedCampaignForSource:()=>campaign,previousIsoDate:()=> '2026-11-27',mccNameForCampaign:()=>''};
  const testedProducts={buildSalesContext:()=>context,buildCampaignStates:()=>({current:[{nome_campanha_exato:'Produto',_status:'ativa'}],paused:[]}),campaignRows:({context:c})=>c.campaigns,apiOperationalCampaignStatus:()=>null,testedProductName:()=> 'Produto',campaignIdentity:()=>({}),campaignSheet:x=>x,buildProductsFromProjection:input=>[{label:'Produto',salesCount:input.catalog.ajustes_testados.produto.values.salesCount,rows:input.overviewRows}]};
  const result=buildLocalTestedProducts({sources:{base,catalog,guruMedia:null,billingSales:[]},accountDirectory:null,exchangeRate:5,projectionExchangeRate:5.1,referenceDate:'2026-11-28',domains:{campaignDatabase,overviewDomain,productCatalog:{normalize:x=>x},testedProducts}});
  assert.equal(result[0].salesCount,7);assert.equal(result[0].rows[0].campaignId,'c');
});
test('base ausente ou falha de leitura não é convertida em zero', async () => {
  await assert.rejects(readTestedProductSalesSources({readBase:async()=>({base:null}),readGuruMedia:async()=>null,readBilling:async()=>[]}),/Base local/);
  await assert.rejects(readTestedProductSalesSources({readBase:async()=>({base:{}}),readGuruMedia:async()=>{throw Error('falha')},readBilling:async()=>[]}),/falha/);
  await assert.rejects(readTestedProductSalesSources({readBase:async()=>({base:{}}),readGuruMedia:async()=>null,readBilling:async()=>null}),/Faturamento/);
});
