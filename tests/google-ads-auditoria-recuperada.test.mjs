import test from 'node:test';import assert from 'node:assert/strict';
import {summarizeGoogleAdsCampaignCreationAudit} from '../src/google-ads/google-ads-campaign-creation-audit.mjs';
const entry={managerCustomerId:'1234567890',customerId:'1234567891',campaignName:'Produto 09',creationAttempts:[{attemptId:'a',state:'uncertain',startedAtUtc:'2026-12-08T19:01:00Z'}],creationResolution:{attemptId:'a',campaignId:'123',campaignStatus:'ENABLED',checkedAtUtc:'2026-12-08T19:03:00Z'}};
const preview={creationAuditVersion:2,creationAuditStartedAtUtc:'2026-12-08T19:00:00Z',entries:[entry]};
test('mostra recuperação e só confirma vínculo com ID correspondente',()=>{let row=summarizeGoogleAdsCampaignCreationAudit({preview,batchCampaigns:[{...entry,campaignId:'123'}]}).rows[0];assert.equal(row.outcome,'recovered');assert.equal(row.recoveryInBatch,true);assert.equal(row.attempts[0].state,'uncertain');row=summarizeGoogleAdsCampaignCreationAudit({preview,batchCampaigns:[{...entry,campaignId:'999'}]}).rows[0];assert.equal(row.recoveryInBatch,false)});
test('não confia em resolução de outra tentativa',()=>{const p={...preview,entries:[{...entry,creationResolution:{...entry.creationResolution,attemptId:'outra'}}]};assert.equal(summarizeGoogleAdsCampaignCreationAudit({preview:p}).rows[0].outcome,'uncertain')});

