import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../src/campaign-delivery/delivery-store.mjs';
const storage = () => { const map = new Map(); return {getItem: k => map.get(k) ?? null, setItem: (k,v) => map.set(k,v)}; };
test('same name, different Guru IDs keep separate data and folders', () => {
  const s = storage();
  const a = m.createCampaignDelivery({platformCode:'GM', offerKey:'34866',offerName:'HomePro #34866',productName:'HomePro',countries:['DE','AT'],affiliateUrl:'https://example.test/a',positiveKeywords:['a']},s);
  const b = m.createCampaignDelivery({platformCode:'GM', offerKey:'34869',offerName:'HomePro #34869',productName:'HomePro',countries:['US'],affiliateUrl:'https://example.test/b',positiveKeywords:['b']},s);
  assert.notEqual(a.id,b.id); assert.notEqual(a.assetFolderName,b.assetFolderName);
  assert.equal(m.createCampaignDelivery({platformCode:'GM',offerKey:'34866',offerName:'HomePro',productName:'HomePro',countries:['DE']},s).id,a.id);
  m.updateCampaignDeliveryPositiveKeywordsForOffer('34869',['new'],s,'GM');
  assert.deepEqual(m.getCampaignDelivery(a.id,s).positiveKeywords,['a']);
  assert.deepEqual(m.getCampaignDelivery(b.id,s).positiveKeywords,['new']);
  assert.equal(m.getCampaignDelivery(b.id,s).affiliateUrl,'https://example.test/b');
  const work={productName:'HomePro',pageAssetsProductName:'HomePro',pageDirectory:`C:\\Products\\${b.assetFolderName}\\pag01`};
  assert.equal(m.getCampaignDeliveryAssetStudioPageDirectory({...b,assetStudioWork:work}),work.pageDirectory);
  assert.equal(m.getCampaignDeliveryAssetStudioPageDirectory({...a,assetStudioWork:work}),'');
  assert.equal(m.getCampaignDeliveryAssetStudioPageDirectory({productName:'HomePro',assetStudioWork:{...work,pageDirectory:'C:\\Products\\HomePro\\pag01'}}),'C:\\Products\\HomePro\\pag01');
});
