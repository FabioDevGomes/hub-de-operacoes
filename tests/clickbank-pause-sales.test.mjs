import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/overview/clickbank-pause-sales.js';
import { resolveTrackingSaleCampaign } from '../src/tracking/tracking-sales-domain.mjs';

const now = Date.parse('2026-12-06T12:00:00Z');
const row = { campaignId: 'internal', c: { nome_campanha_exato: 'Produto 01 (CB-BB-US)' }, googleAdsCampaignAction: { mappingStatus:'mapped', customerId:'1234567890', campaignId:'12345' } };
const campaigns = [{ google_ads_campaign_id:'12345', conta_id:'1234567890', mcc_id:'1234567891', google_ads_campaign_origem:'hub_created' }];
const sale = { attributionStatus:'matched', clickCampaignCandidate:{status:'candidate',campaignId:'12345'} };
const metadata = { campaignAttributionComplete:true, generatedAtUtc:'2026-12-06T11:59:00Z' };
const project = (sales, meta = metadata, rows = campaigns) => HubClickBankPauseSales.project({sales,metadata:meta},rows,resolveTrackingSaleCampaign);
const status = (data, campaign = row, time = now) => HubClickBankPauseSales.status(campaign,data,time);

test('venda ClickBank atribuída protege somente campanha e conta identificadas', () => {
  const data = project([sale]);
  assert.equal(status(data), 'sale');
  assert.equal(status(data,{...row,googleAdsCampaignAction:{...row.googleAdsCampaignAction,customerId:'1234567899'}}), 'none');
  assert.equal(status(project([])), 'none');
  assert.equal(status(data,{...row,c:{nome_campanha_exato:'Produto (GM-BB-US)'}}), 'other');
});

test('dados antigos ou atribuição incerta bloqueiam ausência de venda', () => {
  assert.equal(status(null), 'unknown');
  assert.equal(status(project([],{})), 'unknown');
  assert.equal(status(project([]),row,now+300001), 'unknown');
  assert.equal(status(project([{attributionStatus:'ambiguous'}])), 'unknown');
  assert.equal(status(project([{...sale,clickCampaignCandidate:{status:'candidate',campaignId:'98765'}}])), 'unknown');
  assert.equal(status(project([sale],metadata,[...campaigns,{...campaigns[0],conta_id:'1234567899'}])), 'unknown');
  assert.equal(status(project([sale]),row,now+300001), 'sale');
});
