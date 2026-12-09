import test from 'node:test';
import assert from 'node:assert/strict';
import { geographicExclusionOptions, geographicExclusionRequest, renderGeographicExclusionDialog } from '../src/product-diary/geographic-exclusion.mjs';
import { excludeGoogleAdsCampaignLocation } from '../src/google-ads/google-ads-campaign-actions-service.mjs';
import '../src/product-diary/domain.js';

test('marcação usa campanha, data e localidade, sem depender do total de cliques', () => {
  const info={managerCustomerId:'1234567890',customerId:'2345678901',campaignId:'1234'};
  const row={date:'2026-12-01',countryId:'2840',regionId:'21132',cityId:'123',clicks:1};
  const key=globalThis.ProductDiaryDomain.geographicConversionKey(info,row);
  assert.ok(key); assert.equal(key,globalThis.ProductDiaryDomain.geographicConversionKey(info,{...row,clicks:2}));
  assert.notEqual(key,globalThis.ProductDiaryDomain.geographicConversionKey(info,{...row,date:'2026-12-02'}));
  assert.notEqual(key,globalThis.ProductDiaryDomain.geographicConversionKey({...info,campaignId:'9876'},row));
  assert.notEqual(key,globalThis.ProductDiaryDomain.geographicConversionKey(info,{...row,cityId:'456'}));
  assert.equal(globalThis.ProductDiaryDomain.geographicConversionKey(info,{...row,date:''}),'');
});

test('ação de conversão distingue marcar e remover sem alterar opções de exclusão', () => {
  const row={country:'Estados Unidos',countryId:'2840'},esc=String;
  assert.match(renderGeographicExclusionDialog(row,'Campanha',esc),/Marcar clique com conversão/);
  assert.match(renderGeographicExclusionDialog(row,'Campanha',esc,true),/Remover marcação de conversão/);
  assert.match(renderGeographicExclusionDialog(row,'Campanha',esc),/não altera conversões no Google Ads/);
});

test('atenção usa chave independente e identifica a mesma linha após atualização', () => {
  const info={managerCustomerId:'1234567890',customerId:'2345678901',campaignId:'1234'},row={date:'2026-12-01',countryId:'2840',regionId:'21132',cityId:'123',clicks:1};
  const key=globalThis.ProductDiaryDomain.geographicAttentionKey(info,row);
  assert.ok(key);assert.notEqual(key,globalThis.ProductDiaryDomain.geographicConversionKey(info,row));
  assert.equal(key,globalThis.ProductDiaryDomain.geographicAttentionKey(info,{...row,clicks:3}));
  assert.notEqual(key,globalThis.ProductDiaryDomain.geographicAttentionKey(info,{...row,date:'2026-12-02'}));
  assert.equal(globalThis.ProductDiaryDomain.geographicAttentionKey(info,{...row,date:''}),'');
  assert.match(renderGeographicExclusionDialog(row,'Campanha',String,false,false),/Marcar atenção/);
  assert.match(renderGeographicExclusionDialog(row,'Campanha',String,true,true),/Remover atenção/);
});

test('identifica cada nível pelo ID e bloqueia cidades não identificadas', () => {
  const options = geographicExclusionOptions({ country:'United States',countryId:'2840',region:'Alabama',regionId:'geoTargetConstants/21132',city:'Não identificada',cityId:'' });
  assert.deepEqual(options.map(value => value.id), ['', '21132', '2840']);
  assert.equal(geographicExclusionOptions({city:'Oneonta',cityId:'geoTargetConstants/123'})[0].id, '123');
  assert.equal(geographicExclusionOptions({city:'Oneonta',cityId:'123 OR 1=1'})[0].id, '');
});

test('modal apresenta os três níveis, protege campos e começa sem confirmação selecionada', () => {
  const esc = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;');
  const html = renderGeographicExclusionDialog({country:'United States',countryId:'2840',region:'Alabama',regionId:'21132',city:'Não identificada'}, 'Campanha <teste>', esc);
  assert.match(html,/Campanha &lt;teste>/); assert.match(html,/Cidade/); assert.match(html,/Região \/ estado/); assert.match(html,/País/);
  assert.match(html,/value="0" disabled/); assert.match(html,/value="1"/); assert.match(html,/value="2"/);
  assert.match(html,/Cancelar/); assert.match(html,/data-geo-confirm disabled/); assert.doesNotMatch(html,/ checked/);
});

test('só permite montar ação para campanha mapeada e local válido', () => {
  const info={mappingStatus:'mapped',managerCustomerId:'1234567890',customerId:'2345678901',campaignId:'1234',campaignName:'Campanha exemplo'};
  const option={id:'2840',type:'country'};
  assert.equal(geographicExclusionRequest(info,option).locationId,'2840');
  assert.throws(()=>geographicExclusionRequest({...info,mappingStatus:'unknown'},option));
  assert.throws(()=>geographicExclusionRequest(info,{...option,id:''}));
  assert.throws(()=>geographicExclusionRequest(info,{...option,type:'unknown'}));
});

test('o cliente rejeita dados inválidos antes de qualquer envio', async () => {
  await assert.rejects(excludeGoogleAdsCampaignLocation({managerCustomerId:'bad',customerId:'2345678901',campaignId:'1234',campaignName:'Teste',locationId:'2840',locationType:'country'}), /segurança/);
});

test('envia somente o local confirmado e exige confirmação do servidor', async () => {
  const input={managerCustomerId:'1234567890',customerId:'2345678901',campaignId:'1234',campaignName:'Teste',locationId:'2840',locationType:'country'};
  let body;
  const fetchImpl=async (_url, init)=>{body=JSON.parse(init.body);return new Response(JSON.stringify({ok:true,operation:'exclude_campaign_location',verified:true,customer_id:'2345678901',campaign_id:'1234',location_id:'2840',location_type:'country'}),{status:200,headers:{'Content-Type':'application/json'}})};
  await excludeGoogleAdsCampaignLocation(input,{fetchImpl,token:'test'});
  assert.equal(body.confirm,true); assert.equal(body.location_id,'2840'); assert.equal(body.campaign_id,'1234');
  await assert.rejects(excludeGoogleAdsCampaignLocation(input,{token:'test',fetchImpl:async()=>new Response(JSON.stringify({ok:true,operation:'exclude_campaign_location',verified:false}),{status:200})}),/confirmar/);
});
