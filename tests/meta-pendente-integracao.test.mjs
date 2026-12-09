import test from 'node:test';import assert from 'node:assert/strict';
import {saveGoogleAdsCampaignBatch,appendGoogleAdsCampaignToBatch,loadGoogleAdsCampaignBatches} from '../src/google-ads/google-ads-campaign-batches-storage.mjs';
import {campaignDeliverySettingsVerified} from '../src/campaign-delivery/progress-domain.mjs';
import {validarMetaPendente} from '../src/google-ads/validacao-meta-pendente.mjs';
import {completionProgress,completeDelivery} from '../src/campaign-delivery/completion-domain.mjs';
import {campaignSetSignature} from '../src/campaign-delivery/progress-domain.mjs';
test('campanha recuperada permanece pendente mesmo com nome da meta e ação conhecidos',()=>{
 const m=new Map(),storage={getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v))};
 const base={managerCustomerId:'1234567890',customerId:'2345678901',campaignId:'1',adGroupId:'42',campaignName:'anterior',status:'PAUSED',source:'created'};
 saveGoogleAdsCampaignBatch({id:'batch',createdAt:'2026-01-01T00:00:00Z',updatedAt:'2026-01-01T00:00:00Z',campaigns:[base],sitelinks:[]},{storage});
 const recovered={...base,campaignId:'2',campaignName:'pendente',status:'ENABLED',adGroupStatus:'ENABLED',campaignChannelType:'SEARCH',verified:true,positiveGeoTargetType:'PRESENCE',customConversionGoalName:'Meta',conversionActionName:'Compra',goalVerification:{checkedAt:'2026-12-09T10:00:00Z',goalName:'Meta',actionName:'Compra',noStandardGoals:false,standardGoalsPending:[{category:'PURCHASE',origin:'WEBSITE'}]}};
 appendGoogleAdsCampaignToBatch('batch',recovered,{storage,allowRecoveredCreated:true});
 const saved=loadGoogleAdsCampaignBatches({storage}).batches[0].campaigns[1];
 assert.equal(saved.goalVerification.noStandardGoals,false);assert.equal(campaignDeliverySettingsVerified(saved),false);
 assert.equal(campaignDeliverySettingsVerified({...saved,goalVerification:{...saved.goalVerification,noStandardGoals:true,standardGoalsPending:[]}}),true);
});
test('falha parcial não libera entrega e repetição sincroniza sem duplicar',async()=>{
 const original={managerCustomerId:'1234567890',customerId:'2345678901',campaignId:'2',campaignName:'pendente',status:'ENABLED',source:'created',verified:true,positiveGeoTargetType:'PRESENCE',customConversionGoalName:'Meta',conversionActionName:'Compra',conversionActionResourceName:'customers/1234567890/conversionActions/7',goalVerification:{checkedAt:'2026-12-09T10:00:00Z',goalName:'Meta',actionName:'Compra',noStandardGoals:false}};
 let local={campaigns:[structuredClone(original)]},central=structuredClone(local),fail=true;
 const opts={campaign:original,lock:fn=>fn(),readLocal:async()=>structuredClone(local),readCentral:async()=>structuredClone(central),inspect:async()=>({campaignId:'2',goalVerified:true,goalName:'Meta',conversionActionName:'Compra',conversionActionResourceName:original.conversionActionResourceName,positiveGeoTargetType:'PRESENCE'}),writeCentral:async(_old,_key,e)=>{central.campaigns[0].goalVerification=e},writeLocal:async(_old,_key,e)=>{if(fail)throw Error('gravação local falhou');local.campaigns[0].goalVerification=e},now:()=> '2026-12-09T10:01:00Z'};
 await assert.rejects(validarMetaPendente(opts),/falhou/);assert.equal(campaignDeliverySettingsVerified(local.campaigns[0]),false);assert.equal(central.campaigns.length,1);
 fail=false;await validarMetaPendente(opts);assert.equal(campaignDeliverySettingsVerified(local.campaigns[0]),true);assert.deepEqual(local.campaigns[0].goalVerification,central.campaigns[0].goalVerification);assert.equal(local.campaigns.length,1);assert.equal(central.campaigns.length,1);
});
test('meta confirmada não substitui comprovação de localização',()=>{assert.equal(campaignDeliverySettingsVerified({source:'created',verified:true,customConversionGoalName:'Meta',conversionActionName:'Compra',goalVerification:{noStandardGoals:true}}),false)});
test('confirmação central antiga não libera entrega com meta pendente',async()=>{const c={customerId:'2345678901',campaignId:'2',goalVerification:{noStandardGoals:false}},sig=campaignSetSignature([c]),shared={images:true,sitelinks:true,targeting:true,exclusions:true},p={batch:{id:'b',campaigns:[c]},curadoria:true,presell:true,campaign:true,campaignSettings:true,shared},copy={batchId:'d',data:{deliveryId:'e',createdCampaigns:[c],workflowStatus:{batchId:'b',campaignSet:sig,campaignSettings:true,expansionBlocked:false,squareImages:true,shared}}};assert.equal(completionProgress(p,{data:copy.data},'e').complete,false);let writes=0;const request=async(path)=>path==='/transaction/read'?{revision:1,results:[{revision:1,state:'present',value:JSON.stringify(copy)}]}:(writes++,{});await assert.rejects(completeDelivery({request,snapshotId:'d',deliveryId:'e',batchId:'b',campaignSet:sig,now:'2026-12-09T10:00:00Z',checkCurrent:()=>true}),/pendências/);assert.equal(writes,0)});
