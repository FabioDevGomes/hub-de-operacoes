import test from 'node:test';
import assert from 'node:assert/strict';
import {scopeDeployJobsForDelivery,resolveCampaignHandoffSelection} from '../src/copy-ficha/copy-ficha-deploy.mjs';
import {deliveryProgress} from '../src/campaign-delivery/progress-domain.mjs';
const target={accountId:'1234567890',accountName:'Conta',publicUrl:'https://a.example.com/',reviewedPublicUrl:'https://a.example.com/',fingerprint:'A'.repeat(64),pageSourceMode:'agent',domain:'a.example.com',status:'published',deploymentState:'success',hasPublished:true};
test('tipos mantêm hospedagem, URLs e conclusão separados',()=>{
 const popup={id:'popup',campaignDeliveryId:'delivery-1',product:'Produto',pageSourceMode:'agent',targets:[target]};
 const robust={...popup,id:'robust',presellType:'robusta',targets:[{...target,publicUrl:'https://b.example.com/',reviewedPublicUrl:'https://b.example.com/',domain:'b.example.com'}]};
 const base={id:'delivery-1',offerKey:'1',countries:['US'],productName:'Produto'};
 assert.deepEqual(scopeDeployJobsForDelivery([popup,robust],base).map(j=>j.id),['popup']);
 assert.deepEqual(scopeDeployJobsForDelivery([popup,robust],{...base,presellType:'robusta'}).map(j=>j.id),['robust']);
 assert.equal(resolveCampaignHandoffSelection([popup],null,{...base,presellType:'robusta'},null).job,null);
 assert.equal(deliveryProgress({delivery:{...base,presellType:'robusta'},jobs:[popup]}).presell,false);
 assert.equal(deliveryProgress({delivery:{...base,presellType:'robusta'},jobs:[popup,robust]}).presell,true);
});
