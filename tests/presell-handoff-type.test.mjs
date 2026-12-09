import test from 'node:test';
import assert from 'node:assert/strict';
import {buildGoogleAdsPresellCampaignHandoff,validateGoogleAdsPresellCampaignHandoff} from '../src/google-ads/google-ads-presell-campaign-handoff.mjs';

test('passagem conserva o tipo robusta e mantém legado sem tipo', () => {
  const target={accountId:'1234567890',accountName:'Conta',publicUrl:'https://a.example.com/',reviewedPublicUrl:'https://a.example.com/',fingerprint:'A'.repeat(64),pageSourceMode:'agent',domain:'a.example.com',status:'published',deploymentState:'success',hasPublished:true};
  const job={id:'job-12345678',campaignDeliveryId:'delivery-1',product:'Produto',pageSourceMode:'agent',targets:[target]};
  const legacy=buildGoogleAdsPresellCampaignHandoff(job);
  assert.equal(legacy.ok,true);
  assert.equal(Object.hasOwn(legacy.payload,'presellType'),false);
  const robust=buildGoogleAdsPresellCampaignHandoff({...job,presellType:'robusta'});
  assert.equal(robust.ok,true);
  assert.equal(validateGoogleAdsPresellCampaignHandoff({...robust.payload,id:'test-handoff-12345'}).presellType,'robusta');
  assert.equal(buildGoogleAdsPresellCampaignHandoff({...job,presellType:'invalida'}).ok,false);
  assert.equal(validateGoogleAdsPresellCampaignHandoff({...robust.payload,id:'test-handoff-12345',presellType:'invalida'}),null);
});
