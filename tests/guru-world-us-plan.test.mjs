import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGuruMediaDeliveryData } from '../src/curadoria/top-performance/guru-media-delivery-domain.mjs';
import { createCampaignDelivery, updateCampaignDeliveryCountriesForOffer, getCampaignDelivery } from '../src/campaign-delivery/delivery-store.mjs';

test('Mundo + Estados Unidos é um plano distinto e preserva a entrega', () => {
  const values = new Map();
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  const offer = { offerId:'123', productName:'Produto', affiliateUrl:'https://example.test' };
  const data = buildGuruMediaDeliveryData({offer, trendsRecord:{pageDraft:{countries:['US','WORLD_US']}}});
  assert.equal(data.geoTargetingMode, 'WORLD_US');
  assert.deepEqual(data.countries, []);
  const original = createCampaignDelivery({...data, countries:['US'], geoTargetingMode:'COUNTRIES'}, storage);
  const [updated] = updateCampaignDeliveryCountriesForOffer('123', data.countries, storage, 'GM', data.geoTargetingMode);
  assert.equal(updated.geoTargetingMode, 'WORLD_US');
  assert.equal(updated.affiliateUrl, original.affiliateUrl);
  assert.equal(getCampaignDelivery(original.id, storage).geoTargetingMode, 'WORLD_US');
});
