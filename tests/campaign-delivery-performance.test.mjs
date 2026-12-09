import test from 'node:test';
import assert from 'node:assert/strict';
import {aggregateDeliveryPerformance} from '../src/campaign-delivery/performance-domain.mjs';
const linked=(id,account='1111111111')=>({campaignId:id,customerId:account,managerCustomerId:'2222222222',campaignName:'Produto '+id});
const campaign=(id,internal,account='111-111-1111')=>({id:internal,conta_id:account,mcc_id:'222-222-2222',google_ads_campaign_id:id});
const row=(id,date,cells)=>({campanha_id:id,data:date,celulas:Object.fromEntries(Object.entries(cells).map(([k,v])=>[k,{value:v}]))});
test('agrega somente campanhas vinculadas e elimina campanhas repetidas',()=>{
 const base={campanhas:[campaign('1','a'),campaign('2','b'),campaign('3','c')],diario:[row('a','2026-11-01',{B:10,C:0,O:2,P:0,F:0}),row('b','2026-11-02',{B:5,C:2,O:3,P:8,F:1}),row('c','2026-11-01',{B:500})]};
 const result=aggregateDeliveryPerformance(base,[linked('1'),linked('1'),linked('2')]);
 assert.equal(result.linked,2);assert.equal(result.withData,2);
 assert.equal(result.metrics.impressions.total,15);assert.equal(result.metrics.clicks.total,2);
 assert.equal(result.metrics.investment.total,5);assert.equal(result.metrics.conversionValue.total,8);
 assert.deepEqual(result.period,{from:'2026-11-01',to:'2026-11-02'});
});
test('preserva zero e ausência; separa campanhas sem vínculo e sem dados',()=>{
 const base={campanhas:[campaign('1','a'),campaign('2','b')],diario:[row('a','2026-11-01',{B:0,C:null,O:''})]};
 const result=aggregateDeliveryPerformance(base,[linked('1'),linked('2'),linked('3')]);
 assert.equal(result.metrics.impressions.total,0);assert.equal(result.metrics.clicks.total,null);
 assert.equal(result.metrics.investment.total,null);assert.equal(result.withData,1);
 assert.deepEqual(result.campaigns.map(x=>x.state),['dados observados','sem dados','sem vínculo']);
});
test('exclui correspondências ambíguas, datas duplicadas e MCC incompatível',()=>{
 const base={campanhas:[campaign('1','a'),campaign('1','b'),campaign('2','c'),{...campaign('3','d'),mcc_id:'333-333-3333'}],diario:[row('a','2026-11-01',{C:10}),row('c','2026-11-01',{C:7}),row('c','2026-11-01',{C:7}),row('d','2026-11-01',{C:100})]};
 const result=aggregateDeliveryPerformance(base,[linked('1'),linked('2'),linked('3')]);
 assert.equal(result.metrics.clicks.total,null);assert.equal(result.conflicts,2);
 assert.deepEqual(result.campaigns.map(x=>x.state),['vínculo ambíguo','datas duplicadas excluídas','sem vínculo']);
});
test('uma conta distinta e um identificador inválido não entram na soma',()=>{
 const base={campanhas:[campaign('1','a')],diario:[row('a','2026-11-01',{C:4})]};
 const result=aggregateDeliveryPerformance(base,[linked('1','9999999999'),linked('','1111111111')]);
 assert.equal(result.linked,2);assert.equal(result.unidentified,1);assert.equal(result.metrics.clicks.total,null);
});


test('não soma duas identidades ligadas ao mesmo diário interno',()=>{
 const base={campanhas:[campaign('1','same'),campaign('2','same')],diario:[row('same','2026-11-01',{C:9})]};
 const result=aggregateDeliveryPerformance(base,[linked('1'),linked('2')]);
 assert.equal(result.metrics.clicks.total,null);assert.equal(result.conflicts,2);
});

test('a projeção real da API é agregada sem alterar a base original',async()=>{
 const {readFile}=await import('node:fs/promises'), vm=await import('node:vm');
 const source=await readFile(new URL('../src/database.js',import.meta.url),'utf8');
 const context=vm.createContext({window:{},structuredClone});vm.runInContext(source,context);
 const database=context.window.CampaignDatabase, base=database.create();
 base.campanhas=[campaign('1','a')];
 base.google_ads_api_daily_captures=[{captureSchemaVersion:2,date:'2026-11-01',capturedAtUtc:'2026-11-02T12:00:00Z',managerCustomerId:'2222222222',customerId:'1111111111',currencyCode:'USD',exchangeRateUsdBrl:5,timeZone:'America/Sao_Paulo',coverageStatus:'rows_returned',rows:[{campaignId:'1',campaignName:'Produto 1',campaignInternalId:'a',mappingStatus:'mapped',impressions:10,clicks:2,conversions:1,costMicros:2000000,conversionsValue:4}]}];
 const original=JSON.stringify(base);
 const projected=database.googleAdsApiOperationalProjection(database.operationalProjection(base));
 const result=aggregateDeliveryPerformance(projected,[linked('1')]);
 assert.equal(result.metrics.impressions.total,10);assert.equal(result.metrics.investment.total,10);assert.equal(result.metrics.conversionValue.total,20);
 assert.equal(JSON.stringify(base),original);
});

test('conta status apenas para identidades únicas e reconhecidas na base local',()=>{
 const base={campanhas:[{...campaign('1','a'),status:'ativa'},{...campaign('2','b'),status:'pausada'},{...campaign('3','c'),status:'pausada',estado_campanha_observado:'REMOVED'},{...campaign('4','d'),status:'historico'}],diario:[]};
 const result=aggregateDeliveryPerformance(base,[linked('1'),linked('1'),linked('2'),linked('3'),linked('4'),linked('5'),linked('')]);
 assert.deepEqual(result.statuses,{active:1,paused:1,unknown:4});
});

test('status do snapshot completo prevalece sobre o cadastro antigo por identidade interna',()=>{
 const base={campanhas:[{...campaign('1','a'),status:'pausada',estado_campanha_observado:'PAUSED'},{...campaign('2','b'),status:'ativa'}],diario:[]};
 const snapshot={statuses:new Map([['a','ENABLED'],['b','PAUSED']])};
 assert.deepEqual(aggregateDeliveryPerformance(base,[linked('1'),linked('2')],snapshot).statuses,{active:1,paused:1,unknown:0});
});
