import test from 'node:test';
import assert from 'node:assert/strict';
import {trackingReadyForCampaignHandoff} from '../src/copy-ficha/copy-ficha-deploy.mjs';
const urls=['https://one.example','https://two.example','https://three.example'];
const job={id:'v2',campaignDeliveryId:'delivery'};
const prepared={ok:true,payload:{targets:urls.map(url=>({url:url+'/'}))}};
function storage({reviewId='v2',hosts=urls,version='v2',jobId='v2',scope='page_view_and_outbound_click',targets=urls}={}){
 const data={'hub:presell-agent-review:v1':JSON.stringify([{id:version,jobId,campaignDeliveryId:'delivery',createdAtUtc:'2026-11-27',targets:targets.map(publicUrl=>({publicUrl}))}]),'hub:presell-agent-selection:v1:delivery':JSON.stringify({schemaVersion:1,byManager:{},trackingValidation:{reviewId,hosts,scope}})};
 return {getItem:key=>data[key]??null};
}
test('exige confirmação da versão e dos três endereços atuais',()=>{
 assert.equal(trackingReadyForCampaignHandoff(job,prepared,storage()),true);
 assert.equal(trackingReadyForCampaignHandoff(job,prepared,storage({hosts:urls.slice(0,2)})),false);
 assert.equal(trackingReadyForCampaignHandoff(job,prepared,storage({reviewId:'v1'})),false);
 assert.equal(trackingReadyForCampaignHandoff(job,prepared,storage({jobId:'v1'})),false);
 assert.equal(trackingReadyForCampaignHandoff(job,prepared,storage({scope:'other'})),false);
 assert.equal(trackingReadyForCampaignHandoff(job,{ok:true,payload:{targets:[{url:urls[0]}]}},storage()),false);
 assert.equal(trackingReadyForCampaignHandoff({...job,campaignDeliveryId:''},prepared,storage()),false);
});
