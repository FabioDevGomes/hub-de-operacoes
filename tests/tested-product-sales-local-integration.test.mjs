import {test} from 'node:test';
import assert from 'node:assert/strict';
globalThis.window=globalThis;
await import('../src/database.js');
await import('../src/product-catalog.js');
await import('../src/overview-domain.js');
await import('../src/tested-products/domain.js');
const {buildLocalTestedProducts}=await import('../src/tested-products/local-sales-sources.mjs');

test('projeção local aplica vendas históricas e ajuste manual de Produtos Testados',()=>{
  const base=CampaignDatabase.create();
  base.manifesto_atual={campanhas:[]};
  base.campanhas=[{id:'c',nome_mcc:'Produto 01',nome_exibicao:'Produto 01',status:'pausada'}];
  base.diario=[{campanha_id:'c',data:'2026-11-27',celulas:{F:{value:3}}}];
  const catalog=ProductCatalog.create();
  const sources={base,catalog,guruMedia:null,billingSales:[]};
  const options={sources,accountDirectory:null,exchangeRate:5,projectionExchangeRate:5.1,referenceDate:'2026-11-28',sourceMode:'mcc',domains:{campaignDatabase:CampaignDatabase,overviewDomain:OverviewDomain,productCatalog:ProductCatalog,testedProducts:TestedProductsDomain}};
  const products=buildLocalTestedProducts(options);
  assert.equal(products.find(x=>x.label==='Produto 01')?.salesCount,3);
  const key=products.find(x=>x.label==='Produto 01').key;
  sources.catalog=ProductCatalog.setTestedAdjustments(catalog,key,{salesCount:7});
  assert.equal(buildLocalTestedProducts(options).find(x=>x.label==='Produto 01')?.salesCount,7);
});

test('modo API respeita a mesma projeção operacional que remove fallback MCC não confirmado',()=>{
  const base=CampaignDatabase.create();base.manifesto_atual={campanhas:[]};
  base.campanhas=[{id:'c',nome_mcc:'Produto 01',nome_exibicao:'Produto 01',status:'pausada'}];
  base.diario=[{campanha_id:'c',data:'2026-11-27',celulas:{F:{value:3}}}];
  const projected=CampaignDatabase.googleAdsApiOperationalProjection(CampaignDatabase.operationalProjection(base,base.manifesto_atual));
  assert.equal(projected.diario[0].celulas.F,undefined);
  const products=buildLocalTestedProducts({sources:{base,catalog:ProductCatalog.create(),guruMedia:null,billingSales:[]},accountDirectory:null,exchangeRate:5,projectionExchangeRate:5.1,referenceDate:'2026-11-28',sourceMode:'api',domains:{campaignDatabase:CampaignDatabase,overviewDomain:OverviewDomain,productCatalog:ProductCatalog,testedProducts:TestedProductsDomain}});
  assert.equal(products.find(x=>x.label==='Produto 01')?.salesCount,0);
  assert.equal(base.diario[0].celulas.F.value,3);
});

test('captura API simulada contribui ao total consolidado sem modificar a base',()=>{
  const base=CampaignDatabase.create();base.manifesto_atual={campanhas:[]};
  base.campanhas=[{id:'c',nome_mcc:'Produto 01',nome_exibicao:'Produto 01',status:'pausada',conta_id:'111-111-1111',mcc_id:'222-222-2222',google_ads_campaign_id:'1'}];
  base.google_ads_api_daily_captures=[{captureSchemaVersion:2,date:'2026-11-01',capturedAtUtc:'2026-11-02T12:00:00Z',managerCustomerId:'2222222222',customerId:'1111111111',currencyCode:'USD',exchangeRateUsdBrl:5,timeZone:'America/Sao_Paulo',coverageStatus:'rows_returned',rows:[{campaignId:'1',campaignName:'Produto 01',campaignInternalId:'c',mappingStatus:'mapped',impressions:10,clicks:2,conversions:2,costMicros:2000000,conversionsValue:4}]}];
  const before=JSON.stringify(base);
  const products=buildLocalTestedProducts({sources:{base,catalog:ProductCatalog.create(),guruMedia:null,billingSales:[]},accountDirectory:null,exchangeRate:5,projectionExchangeRate:5.1,referenceDate:'2026-11-28',sourceMode:'api',domains:{campaignDatabase:CampaignDatabase,overviewDomain:OverviewDomain,productCatalog:ProductCatalog,testedProducts:TestedProductsDomain}});
  assert.equal(products.find(x=>x.label==='Produto 01')?.salesCount,2);
  assert.equal(JSON.stringify(base),before);
});


