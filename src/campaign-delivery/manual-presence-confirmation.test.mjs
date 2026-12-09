import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignDeliverySettingsVerified} from './progress-domain.mjs?v=13';
import {canConfirmPresenceManually,resolveManualPresenceLink,saveManualPresenceConfirmation} from './manual-presence-confirmation.mjs';

const BATCH_KEY='hub.google-ads.campaign-creation.batches:v1';
const SNAP_KEY='hub:campaign-snapshot:v1:snapshot-09';
function fixture({withoutDraftId=false}={}){
  const campaign={managerCustomerId:'1234567890',customerId:'2345678901',campaignId:'42',campaignName:'BlueLume 09',source:'created',verified:true,positiveGeoTargetType:'LOCATION_OF_PRESENCE_OR_INTEREST',customConversionGoalName:'Compra',conversionActionName:'Compra off-line',goalVerification:{noStandardGoals:true}};
  const batch={id:'batch-09',...(withoutDraftId?{}:{draftId:'snapshot-09'}),updatedAt:'2026-12-09T10:00:00.000Z',formSnapshot:{__hub_campaign_delivery_source:{deliveryId:'delivery-09'}},campaigns:[campaign]};
  const batches={schemaVersion:1,batches:[batch]};
  const snapshot={schemaVersion:1,batchId:'snapshot-09',savedAt:'2026-12-09T10:00:00.000Z',data:{deliveryId:'delivery-09',createdCampaigns:[campaign],localBatchProvenance:{batchId:'batch-09',capturedBatch:batch},workflowStatus:{batchId:'batch-09',campaignSet:'["2345678901:42"]',shared:{images:true,sitelinks:true,targeting:true,exclusions:true},campaignSettings:false,expansionBlocked:false,updatedAt:batch.updatedAt,squareImages:true}}};
  let centralBatches=JSON.stringify(batches),centralSnapshot=JSON.stringify(snapshot),localValue=centralBatches;
  const storage={getItem:key=>key===BATCH_KEY?localValue:null,setItem:(key,value)=>{if(key===BATCH_KEY)localValue=value}};
  const request=async(path,input)=>{
    if(path==='/transaction/read'){
      if(input.expectedRevision!==undefined&&input.expectedRevision!==1)throw Error('revision changed');
      return {revision:1,results:input.operations.map(op=>({revision:1,state:'present',value:op.input.key===BATCH_KEY?centralBatches:centralSnapshot}))};
    }
    assert.equal(path,'/transaction');
    assert.equal(input.expectedRevision,1);
    for(const op of input.operations){if(op.input.key===BATCH_KEY)centralBatches=op.input.value;else if(op.input.key===SNAP_KEY)centralSnapshot=op.input.value;else assert.fail('key inesperada');}
    return {revision:2,results:input.operations.map(()=>({revision:2}))};
  };
  return {campaign,batch,progress:{deliveryId:'delivery-09',ambiguous:false,batch},request,storage,read:()=>({batches:JSON.parse(centralBatches),snapshot:JSON.parse(centralSnapshot),local:JSON.parse(localValue)})};
}

test('confirma presença manual no lote e na cópia, sem chamada ao Google Ads',async()=>{
  const f=fixture();
  assert.equal(canConfirmPresenceManually(f.campaign),true);
  const result=await saveManualPresenceConfirmation({request:f.request,storage:f.storage,deliveryId:'delivery-09',batchId:'batch-09',snapshotId:'snapshot-09',customerId:f.campaign.customerId,campaignId:f.campaign.campaignId,confirmedAt:'2026-12-09T12:00:00.000Z'});
  const saved=f.read(),batchCampaign=saved.batches.batches[0].campaigns[0],copyCampaign=saved.snapshot.data.createdCampaigns[0];
  assert.equal(result.campaignSettings,true);
  assert.equal(campaignDeliverySettingsVerified(batchCampaign),true);
  assert.equal(campaignDeliverySettingsVerified(copyCampaign),true);
  assert.deepEqual(batchCampaign.manualPresenceConfirmation,copyCampaign.manualPresenceConfirmation);
  assert.equal(saved.snapshot.data.workflowStatus.campaignSettings,true);
  assert.equal(saved.snapshot.data.localBatchProvenance.capturedBatch.campaigns[0].manualPresenceConfirmation,undefined);
  assert.deepEqual(saved.local.batches[0].campaigns[0],batchCampaign);
});

test('resolve o vínculo direto da entrega quando não existe cópia de preparação identificada',()=>{
  const f=fixture({withoutDraftId:true});
  assert.deepEqual(resolveManualPresenceLink({deliveryId:'delivery-09',batch:f.batch}),{batchId:'batch-09',snapshotId:''});
  assert.equal(resolveManualPresenceLink({deliveryId:'outra-entrega',batch:f.batch}),null);
});

test('resolve vínculo do lote único calculado pela Entrega sem marcador direto',()=>{
  const f=fixture(),batch={...f.batch,formSnapshot:{}};
  const progress={deliveryId:'delivery-09',ambiguous:false,batch};
  assert.deepEqual(resolveManualPresenceLink({deliveryId:'delivery-09',batch,progress}),{batchId:'batch-09',snapshotId:''});
  assert.equal(resolveManualPresenceLink({deliveryId:'delivery-09',batch,progress:{...progress,ambiguous:true}}),null);
  assert.equal(resolveManualPresenceLink({deliveryId:'outra-entrega',batch,progress}),null);
});

test('confirma presença manual em campanha recuperada vinculada à entrega sem draftId',async()=>{
  const f=fixture({withoutDraftId:true}),snapshotBefore=f.read().snapshot;
  const result=await saveManualPresenceConfirmation({request:f.request,storage:f.storage,deliveryId:'delivery-09',batchId:'batch-09',progress:f.progress,expectedRevision:1,customerId:f.campaign.customerId,campaignId:f.campaign.campaignId,confirmedAt:'2026-12-09T12:00:00.000Z'});
  const saved=f.read(),batchCampaign=saved.batches.batches[0].campaigns[0];
  assert.equal(result.campaignSettings,true);
  assert.equal(campaignDeliverySettingsVerified(batchCampaign),true);
  assert.equal(batchCampaign.manualPresenceConfirmation.source,'user_manual');
  assert.equal(saved.snapshot.data.createdCampaigns[0].manualPresenceConfirmation,undefined);
  assert.deepEqual(saved.snapshot,snapshotBefore);
  assert.deepEqual(saved.local.batches[0].campaigns[0],batchCampaign);
});

test('confirma presença pelo lote único que o progresso central associa à entrega',async()=>{
  const f=fixture(),data=f.read();
  delete data.batches.batches[0].formSnapshot.__hub_campaign_delivery_source;
  delete data.local.batches[0].formSnapshot.__hub_campaign_delivery_source;
  let localValue=JSON.stringify(data.local),centralBatches=JSON.stringify(data.batches),centralSnapshot=JSON.stringify(data.snapshot);
  const storage={getItem:key=>key===BATCH_KEY?localValue:null,setItem:(key,value)=>{if(key===BATCH_KEY)localValue=value}};
  const request=async(path,input)=>{
    if(path==='/transaction/read'){
      assert.equal(input.expectedRevision,1);
      return {revision:1,results:input.operations.map(op=>({revision:1,state:'present',value:op.input.key===BATCH_KEY?centralBatches:centralSnapshot}))};
    }
    assert.equal(path,'/transaction');
    for(const op of input.operations)if(op.input.key===BATCH_KEY)centralBatches=op.input.value;
    return {revision:2,results:input.operations.map(()=>({revision:2}))};
  };
  const result=await saveManualPresenceConfirmation({request,storage,deliveryId:'delivery-09',batchId:'batch-09',progress:f.progress,expectedRevision:1,customerId:f.campaign.customerId,campaignId:f.campaign.campaignId,confirmedAt:'2026-12-09T12:00:00.000Z'});
  assert.equal(result.changed,true);
  assert.equal(JSON.parse(localValue).batches[0].campaigns[0].manualPresenceConfirmation.source,'user_manual');
});

test('ignora registro histórico com mesmo ID e seleciona a única assinatura vinculada',async()=>{
  const f=fixture(),data=f.read();
  const historical={...data.batches.batches[0],formSnapshot:{},campaigns:[{...f.campaign,campaignId:'41'}]};
  const current={...data.batches.batches[0],formSnapshot:{}};
  const progress={deliveryId:'delivery-09',ambiguous:false,batch:current};
  let localValue=JSON.stringify({...data.local,batches:[historical,current]});
  let centralBatches=JSON.stringify({...data.batches,batches:[historical,current]});
  const storage={getItem:key=>key===BATCH_KEY?localValue:null,setItem:(key,value)=>{if(key===BATCH_KEY)localValue=value}};
  const request=async(path,input)=>{
    if(path==='/transaction/read')return {revision:1,results:input.operations.map(()=>({revision:1,state:'present',value:centralBatches}))};
    assert.equal(path,'/transaction');
    centralBatches=input.operations[0].input.value;
    return {revision:2,results:input.operations.map(()=>({revision:2}))};
  };
  const result=await saveManualPresenceConfirmation({request,storage,deliveryId:'delivery-09',batchId:'batch-09',progress,expectedRevision:1,customerId:f.campaign.customerId,campaignId:f.campaign.campaignId,confirmedAt:'2026-12-09T12:00:00.000Z'});
  assert.equal(result.changed,true);
  const saved=JSON.parse(localValue).batches;
  assert.equal(saved[0].campaigns[0].manualPresenceConfirmation,undefined);
  assert.equal(saved[1].campaigns[0].manualPresenceConfirmation.source,'user_manual');
});

test('aceita lote normalizado no progresso quando identidade, campanhas e revisão coincidem',async()=>{
  const f=fixture(),data=f.read();
  delete data.batches.batches[0].formSnapshot.__hub_campaign_delivery_source;
  delete data.local.batches[0].formSnapshot.__hub_campaign_delivery_source;
  let localValue=JSON.stringify(data.local),centralBatches=JSON.stringify(data.batches);
  const storage={getItem:key=>key===BATCH_KEY?localValue:null,setItem:(key,value)=>{if(key===BATCH_KEY)localValue=value}};
  const normalizedBatch={...f.batch,normalizedDefault:true,formSnapshot:{}};
  const request=async(path,input)=>{
    if(path==='/transaction/read'){
      assert.equal(input.expectedRevision,1);
      return {revision:1,results:input.operations.map(()=>({revision:1,state:'present',value:centralBatches}))};
    }
    assert.equal(path,'/transaction');
    for(const op of input.operations)if(op.input.key===BATCH_KEY)centralBatches=op.input.value;
    return {revision:2,results:input.operations.map(()=>({revision:2}))};
  };
  const result=await saveManualPresenceConfirmation({request,storage,deliveryId:'delivery-09',batchId:'batch-09',progress:{...f.progress,batch:normalizedBatch},expectedRevision:1,customerId:f.campaign.customerId,campaignId:f.campaign.campaignId,confirmedAt:'2026-12-09T12:00:00.000Z'});
  assert.equal(result.changed,true);
  assert.equal(JSON.parse(localValue).batches[0].campaigns[0].manualPresenceConfirmation.source,'user_manual');
});

test('não grava se a revisão do progresso mudar antes da leitura do lote',async()=>{
  const f=fixture(),before=f.read();
  const request=async(path,input)=>{
    if(path==='/transaction/read'){
      assert.equal(input.expectedRevision,2);
      return {revision:1,results:input.operations.map(()=>({revision:1,state:'present',value:JSON.stringify(before.batches)}))};
    }
    assert.fail('nenhuma gravação deve ser enviada');
  };
  await assert.rejects(saveManualPresenceConfirmation({request,storage:f.storage,deliveryId:'delivery-09',batchId:'batch-09',progress:f.progress,expectedRevision:2,customerId:f.campaign.customerId,campaignId:f.campaign.campaignId}),/revisão do lote mudou/);
  assert.deepEqual(f.read().batches,before.batches);
});

test('não permite presença manual quando ainda falta a meta',async()=>{
  const f=fixture();
  f.campaign.goalVerification.noStandardGoals=false;
  assert.equal(canConfirmPresenceManually(f.campaign),false);
});

test('não grava se as cópias locais e centrais divergirem',async()=>{
  const f=fixture(),local=f.read().batches;local.batches[0].campaigns[0].campaignName='Nome divergente';f.storage.setItem(BATCH_KEY,JSON.stringify(local));
  await assert.rejects(saveManualPresenceConfirmation({request:f.request,storage:f.storage,deliveryId:'delivery-09',batchId:'batch-09',snapshotId:'snapshot-09',customerId:f.campaign.customerId,campaignId:f.campaign.campaignId,confirmedAt:'2026-12-09T12:00:00.000Z'}),/campaigns\[0\]\.campaignName/);
});

test('aceita diferenças apenas de formatação JSON mantendo a igualdade dos dados',async()=>{
  const f=fixture();
  f.storage.setItem(BATCH_KEY,JSON.stringify(f.read().batches,null,2));
  const result=await saveManualPresenceConfirmation({request:f.request,storage:f.storage,deliveryId:'delivery-09',batchId:'batch-09',snapshotId:'snapshot-09',customerId:f.campaign.customerId,campaignId:f.campaign.campaignId,confirmedAt:'2026-12-09T12:00:00.000Z'});
  assert.equal(result.changed,true);
});

test('preserva outros lotes divergentes e confirma somente o lote selecionado',async()=>{
  const f=fixture(),local=f.read().batches;local.archivedBatches=[{id:'local-only'}];f.storage.setItem(BATCH_KEY,JSON.stringify(local));
  const result=await saveManualPresenceConfirmation({request:f.request,storage:f.storage,deliveryId:'delivery-09',batchId:'batch-09',snapshotId:'snapshot-09',customerId:f.campaign.customerId,campaignId:f.campaign.campaignId,confirmedAt:'2026-12-09T12:00:00.000Z'});
  assert.equal(result.changed,true);
  assert.deepEqual(f.read().local.archivedBatches,[{id:'local-only'}]);
  assert.equal(f.read().batches.archivedBatches,undefined);
});

test('usa o draftId para selecionar o lote correto mesmo com id de lote repetido',async()=>{
  const f=fixture();
  const data=f.read();
  const duplicate={...data.batches.batches[0],draftId:'snapshot-older',campaigns:[{...f.campaign,campaignId:'41'}]};
  let localValue=JSON.stringify({...data.local,batches:[...data.local.batches,duplicate]});
  let centralBatches=JSON.stringify({...data.batches,batches:[...data.batches.batches,duplicate]});
  let centralSnapshot=JSON.stringify(data.snapshot);
  const storage={getItem:key=>key===BATCH_KEY?localValue:null,setItem:(key,value)=>{if(key===BATCH_KEY)localValue=value}};
  const request=async(path,input)=>{
    if(path==='/transaction/read')return {revision:1,results:input.operations.map(op=>({revision:1,state:'present',value:op.input.key===BATCH_KEY?centralBatches:centralSnapshot}))};
    assert.equal(path,'/transaction');
    for(const op of input.operations){if(op.input.key===BATCH_KEY)centralBatches=op.input.value;else if(op.input.key===SNAP_KEY)centralSnapshot=op.input.value;}
    return {revision:2,results:input.operations.map(()=>({revision:2}))};
  };
  await saveManualPresenceConfirmation({request,storage,deliveryId:'delivery-09',batchId:'batch-09',snapshotId:'snapshot-09',customerId:f.campaign.customerId,campaignId:f.campaign.campaignId,confirmedAt:'2026-12-09T12:00:00.000Z'});
  const saved=JSON.parse(localValue);
  assert.ok(saved.batches[0].campaigns[0].manualPresenceConfirmation);
  assert.equal(saved.batches[1].campaigns[0].manualPresenceConfirmation,undefined);
});

test('aceita vínculo único da entrega pelo draftId e valida a cópia vinculada',async()=>{
  const f=fixture(),data=f.read();
  delete data.batches.batches[0].formSnapshot.__hub_campaign_delivery_source;
  delete data.local.batches[0].formSnapshot.__hub_campaign_delivery_source;
  delete data.snapshot.data.localBatchProvenance.capturedBatch.formSnapshot.__hub_campaign_delivery_source;
  let localValue=JSON.stringify(data.local),centralBatches=JSON.stringify(data.batches),centralSnapshot=JSON.stringify(data.snapshot);
  const storage={getItem:key=>key===BATCH_KEY?localValue:null,setItem:(key,value)=>{if(key===BATCH_KEY)localValue=value}};
  const request=async(path,input)=>{
    if(path==='/transaction/read')return {revision:1,results:input.operations.map(op=>({revision:1,state:'present',value:op.input.key===BATCH_KEY?centralBatches:centralSnapshot}))};
    assert.equal(path,'/transaction');
    for(const op of input.operations){if(op.input.key===BATCH_KEY)centralBatches=op.input.value;else if(op.input.key===SNAP_KEY)centralSnapshot=op.input.value;}
    return {revision:2,results:input.operations.map(()=>({revision:2}))};
  };
  const result=await saveManualPresenceConfirmation({request,storage,deliveryId:'delivery-09',batchId:'batch-09',snapshotId:'snapshot-09',customerId:f.campaign.customerId,campaignId:f.campaign.campaignId,confirmedAt:'2026-12-09T12:00:00.000Z'});
  assert.equal(result.campaignSettings,true);
});

test('registra presença na cópia central quando a entrega tem snapshot único sem lote na store',async()=>{
  const f=fixture(),data=f.read();
  let localValue=JSON.stringify({schemaVersion:1,batches:[]}),centralBatches=JSON.stringify({schemaVersion:1,batches:[{id:'other-batch',campaigns:[]}]}),centralSnapshot=JSON.stringify(data.snapshot);
  const storage={getItem:key=>key===BATCH_KEY?localValue:null,setItem:(key,value)=>{if(key===BATCH_KEY)localValue=value}};
  const request=async(path,input)=>{
    if(path==='/transaction/read')return {revision:1,results:input.operations.map(op=>({revision:1,state:'present',value:op.input.key===BATCH_KEY?centralBatches:centralSnapshot}))};
    assert.equal(path,'/transaction');
    assert.equal(input.operations.length,1);
    assert.equal(input.operations[0].input.key,SNAP_KEY);
    centralSnapshot=input.operations[0].input.value;
    return {revision:2,results:[{revision:2}]};
  };
  const result=await saveManualPresenceConfirmation({request,storage,deliveryId:'delivery-09',batchId:'batch-09',snapshotId:'snapshot-09',customerId:f.campaign.customerId,campaignId:f.campaign.campaignId,confirmedAt:'2026-12-09T12:00:00.000Z'});
  const snapshot=JSON.parse(centralSnapshot);
  assert.equal(result.changed,true);
  assert.equal(result.campaignSettings,true);
  assert.equal(campaignDeliverySettingsVerified(snapshot.data.createdCampaigns[0]),true);
  assert.equal(snapshot.data.workflowStatus.campaignSettings,true);
  assert.deepEqual(JSON.parse(localValue).batches,[]);
});
