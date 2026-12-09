import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignOfferSource,curationUrlForSource} from '../src/product-diary/offer-link.mjs';

const action={mappingStatus:'mapped',managerCustomerId:'1234567890',customerId:'2345678901',campaignId:'123'};
const source=(platformCode,offerKey)=>({platformCode,offerKey});
const batch=(origin,campaignId='123')=>({formSnapshot:{__hub_campaign_delivery_source:origin},campaigns:[{managerCustomerId:'1234567890',customerId:'2345678901',campaignId}]});
test('abre a curadoria Guru Media pela oferta vinculada à campanha exata',async()=>{
  const resolved=await campaignOfferSource({googleAdsCampaignAction:action,campaignBatches:[batch(source('GM','34200'))]});
  assert.equal(curationUrlForSource(resolved),'/curadoria/top-performance/?offerId=34200');
});
test('abre a curadoria ClickBank usando a chave codificada da oferta',async()=>{
  const resolved=await campaignOfferSource({googleAdsCampaignAction:action,campaignBatches:[batch(source('CB','offer key/1'))]});
  assert.equal(curationUrlForSource(resolved),'/curadoria/clickbank-top-offers/?offerKey=offer%20key%2F1');
});
test('recusa vínculo ausente, outra campanha e fontes divergentes',async()=>{
  assert.equal(curationUrlForSource(await campaignOfferSource({googleAdsCampaignAction:action,campaignBatches:[batch(source('GM','1'),'999')]})),null);
  assert.equal(curationUrlForSource(await campaignOfferSource({googleAdsCampaignAction:action,campaignBatches:[batch(source('GM','1')),batch(source('GM','2'))]})),null);
  assert.equal(curationUrlForSource(await campaignOfferSource({googleAdsCampaignAction:{...action,mappingStatus:'unmapped'},campaignBatches:[batch(source('GM','1'))]})),null);
  assert.equal(curationUrlForSource(source('GM','../123')),null);
});
test('lê entrega central com identidade exata e bloqueia conflito com lote local',async()=>{
  const central={snapshotClient:{list:async()=>({snapshots:[{data:{deliveryId:'delivery1',createdCampaigns:[{managerCustomerId:'1234567890',customerId:'2345678901',campaignId:'123'}]}}]})},handoffClient:{readDelivery:async()=>source('GM','34200')}};
  const snapshot={googleAdsCampaignAction:action,campaignBatches:[]};
  assert.equal(curationUrlForSource(await campaignOfferSource(snapshot,central)),'/curadoria/top-performance/?offerId=34200');
  snapshot.campaignBatches=[batch(source('GM','34201'))];
  assert.equal(await campaignOfferSource(snapshot,central),null);
});
