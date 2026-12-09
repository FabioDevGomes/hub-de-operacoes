import {test} from 'node:test';
import assert from 'node:assert/strict';
import {campaignProductTrendsUrl} from '../src/product-diary/product-trends.mjs';

test('usa nome da campanha sem depender da curadoria e pesquisa no mundo',()=>{
  const snapshot={name:'04/11 - Cozy Cove Pro Heater 11B (GM-NBB-US) 50% - U$ 90.00'};
  const url=new URL(campaignProductTrendsUrl(snapshot));
  assert.equal(url.hostname,'trends.google.com');
  assert.equal(url.searchParams.get('q'),'Cozy Cove Pro Heater');
  assert.equal(url.searchParams.has('geo'),false);
  assert.equal(url.searchParams.get('date'),'today 1-m');
});
test('prefere o nome confirmado da oferta e usa o nome do produto como alternativa',()=>{
  assert.equal(new URL(campaignProductTrendsUrl({productName:'Produto local'},{productName:'Produto da oferta'})).searchParams.get('q'),'Produto da oferta');
  assert.equal(new URL(campaignProductTrendsUrl({productName:'Produto local'})).searchParams.get('q'),'Produto local');
  assert.equal(campaignProductTrendsUrl({productName:'Sem nome'}),null);
});
