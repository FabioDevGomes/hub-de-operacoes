import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGuruMediaDeliveryData } from '../src/curadoria/top-performance/guru-media-delivery-domain.mjs';
import { updateCampaignDeliveryBrandBiddingForOffer, CAMPAIGN_DELIVERY_STORAGE_KEY } from '../src/campaign-delivery/delivery-store.mjs';
import { createExperimentalRepository } from '../scripts/central-isolada/repositorio-entrega-experimental.mjs';

test('Guru Media usa BB por padrão e preserva NBB escolhido', () => {
  assert.equal(buildGuruMediaDeliveryData({offer:{offerId:'1'}}).brandBidding,'brand_bidding');
  assert.equal(buildGuruMediaDeliveryData({offer:{offerId:'1',brandBidding:'no_brand_bidding'}}).brandBidding,'no_brand_bidding');
});

test('atualiza apenas a entrega correspondente e rejeita ambiguidades', () => {
  const records=[{id:'a',offerKey:'1',platformCode:'GM',brandBidding:'no_brand_bidding',extra:{kept:true}},{id:'b',offerKey:'2',platformCode:'GM',brandBidding:'no_brand_bidding'}];
  let value=JSON.stringify(records);
  const storage={getItem:key=>key===CAMPAIGN_DELIVERY_STORAGE_KEY?value:null,setItem:(key,v)=>{assert.equal(key,CAMPAIGN_DELIVERY_STORAGE_KEY);value=v;}};
  updateCampaignDeliveryBrandBiddingForOffer('1','brand_bidding',storage,'GM');
  const result=JSON.parse(value);
  assert.equal(result[0].brandBidding,'brand_bidding');
  assert.deepEqual(result[0].extra,records[0].extra);
  assert.deepEqual(result[1],records[1]);
  assert.throws(()=>updateCampaignDeliveryBrandBiddingForOffer('1','bad',storage,'GM'));
  value=JSON.stringify([...records,{...records[0],id:'c'}]);
  const before=value;
  assert.throws(()=>updateCampaignDeliveryBrandBiddingForOffer('1','brand_bidding',storage,'GM'));
  assert.equal(value,before);
});

test('base central atualiza a classificação em transação isolada', async () => {
  const repo=createExperimentalRepository();
  const created=await repo.create(1,{offerKey:'1',platformCode:'GM',offerName:'Produto',productName:'Produto',countries:['US'],brandBidding:'no_brand_bidding'});
  await repo.updateBrandBidding(created.version,'1','brand_bidding','GM');
  const snapshot=await repo.list();
  assert.equal(snapshot.records[0].brandBidding,'brand_bidding');
});
