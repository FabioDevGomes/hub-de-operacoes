import {test} from 'node:test';
import assert from 'node:assert/strict';
import {syncCampaignConfirmations, progressWithCentralConfirmations, resolveDeliveryCampaignSnapshot} from '../src/google-ads/campanha-confirmacoes-central.mjs';
import {campaignSetSignature, sharedStepFingerprint} from '../src/campaign-delivery/progress-domain.mjs';

test('sincroniza somente lote vinculado ao mesmo conjunto e projeta confirmações', async () => {
  const campaign = {customerId:'1234567890', campaignId:'123', source:'created', verified:true, positiveGeoTargetType:'PRESENCE', customConversionGoalName:'Meta', conversionActionName:'Compra'};
  const batch = {id:'batch1', draftId:'draft1', updatedAt:'2026-11-20T10:00:00Z', formSnapshot:{__hub_campaign_delivery_source:{deliveryId:'delivery1'}}, campaigns:[campaign], sitelinks:[]};
  const signature = campaignSetSignature(batch.campaigns);
  batch.workflowConfirmations = Object.fromEntries(['targeting','exclusions','images'].map(step => [step,{campaignSet:signature,fingerprint:sharedStepFingerprint(batch,step),confirmedAtUtc:'2026-11-20T10:00:00Z'}]));
  campaign.sitelinksResult={verified:true,signature:'[]'};
  let snapshot={batchId:'draft1',data:{deliveryId:'delivery1',createdCampaigns:[{...campaign}]}};
  let writes=0;
  const client={read:async()=>({snapshot,revision:1,raw:'old'}),save:async(id,data)=>{writes++;snapshot={batchId:id,data}}};
  assert.equal(await syncCampaignConfirmations(client,snapshot,[batch],{isExpansionBlocked:()=>false}),true);
  assert.equal(writes,1);
  const progress=progressWithCentralConfirmations({batch:null,curadoria:true,assets:true,presell:true,expansionBlocked:false},snapshot);
  assert.equal(progress.complete,true);
  assert.equal(await syncCampaignConfirmations(client,snapshot,[batch],{isExpansionBlocked:()=>false}),false);
  assert.equal(writes,1);
  const different={...snapshot,data:{...snapshot.data,createdCampaigns:[{...campaign,campaignId:'999'}]}};
  assert.equal(progressWithCentralConfirmations({batch:null},different).batch,null);
  assert.equal(await syncCampaignConfirmations(client,different,[batch]),false);
});

test('prévia antiga sem tentativas não torna ambíguo o único lote criado',()=>{
  const preview={data:{preview:{entries:[{state:'previewed',creationAttempts:[]}]}}};
  const batch={data:{createdCampaigns:[{customerId:'1234567890',campaignId:'123'}]}};
  assert.deepEqual(resolveDeliveryCampaignSnapshot([preview,batch]),{snapshot:batch,ambiguous:false});
  const uncertain={data:{preview:{entries:[{state:'in_flight',creationAttempts:[{state:'in_flight'}]}]}}};
  assert.equal(resolveDeliveryCampaignSnapshot([uncertain,batch]).ambiguous,true);
  assert.equal(resolveDeliveryCampaignSnapshot([batch,{...batch}]).ambiguous,true);
  assert.equal(resolveDeliveryCampaignSnapshot([{data:{}},batch]).ambiguous,true);
});

test('sincroniza imagens pelo resultado quadrado confirmado sem inventar sitelinks ou públicos',async()=>{
 const campaign={customerId:'1234567890',campaignId:'123'};
 const batch={id:'batch',draftId:'draft',updatedAt:'2026-12-08T00:00:00Z',formSnapshot:{__hub_campaign_delivery_source:{deliveryId:'delivery'}},campaigns:[campaign]};
 let snapshot={batchId:'draft',data:{deliveryId:'delivery',createdCampaigns:[campaign]}};
 const client={read:async()=>({snapshot}),save:async(id,data)=>{snapshot={batchId:id,data}}};
 await syncCampaignConfirmations(client,snapshot,[batch],{isExpansionBlocked:()=>false,isSquareImageReady:()=>true});
 assert.equal(snapshot.data.workflowStatus.squareImages,true);
 assert.equal(snapshot.data.workflowStatus.shared.images,true);
 assert.equal(snapshot.data.workflowStatus.shared.sitelinks,false);
 assert.equal(snapshot.data.workflowStatus.shared.targeting,false);
 assert.equal(snapshot.data.workflowStatus.shared.exclusions,false);
});

