import test from 'node:test';import assert from 'node:assert/strict';
import {sharedStepStatus} from '../src/campaign-delivery/progress-domain.mjs';
const campaigns=[{managerCustomerId:'1111111111',customerId:'2222222222',campaignId:'3'},{managerCustomerId:'1111111111',customerId:'2222222222',campaignId:'4'}];
const event=c=>({id:c.campaignId,source:'google_ads_ui',linked:true,managerCustomerId:c.managerCustomerId,customerId:c.customerId,campaignId:c.campaignId,recordedAt:'2026-11-28T12:00:00Z'});
test('confirmação por campanha satisfaz imagem do lote sem confirmação duplicada',()=>assert.equal(sharedStepStatus({campaigns,imageManualVerifications:campaigns.map(event)}).images,true));
test('conjunto parcial não comprova as campanhas restantes',()=>assert.equal(sharedStepStatus({campaigns,imageManualVerifications:[event(campaigns[0])]}).images,false));
test('campanha acrescentada exige conferência própria',()=>assert.equal(sharedStepStatus({campaigns:[...campaigns,{...campaigns[0],campaignId:'5'}],imageManualVerifications:campaigns.map(event)}).images,false));
