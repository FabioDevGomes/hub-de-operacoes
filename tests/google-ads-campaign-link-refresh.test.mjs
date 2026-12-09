import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const source = await readFile(new URL('../src/google-ads/google-ads-campaign-creation-view.mjs', import.meta.url), 'utf8');
const appSource = await readFile(new URL('../src/index.template.html', import.meta.url), 'utf8');


test('confere o estado persistido antes de exibir o botão de vínculo e atualiza após renderizar outra aba', () => {
  const refreshStart = source.indexOf('async function refreshHubCampaignRecovery()');
  const refreshEnd = source.indexOf('async function registerSavedHubCampaigns()', refreshStart);
  assert.notEqual(refreshStart, -1);
  assert.notEqual(refreshEnd, -1);
  const refresh = source.slice(refreshStart, refreshEnd);
  assert.match(refresh, /hubCampaignRecovery\.hidden\s*=\s*true/);
  assert.match(refresh, /await savedHubCampaignRecoveryPlan\(\)/);
  assert.match(refresh, /if\s*\(plan\.error\)/);
  assert.match(refresh, /if\s*\(!plan\.pendingCampaigns\.length\)\s*return/);
  assert.match(source, /existing\.refreshHubCampaignRecovery\?\.\(\)/);
  assert.match(appSource, /async function readSavedGoogleAdsHubCampaignRecoveryStatus\(campaigns\)\{const stored=await CampaignBaseReader\.read\(\{openDatabase:openLocalDb\}\)/);
  assert.match(appSource, /getSavedHubCampaignRecoveryStatus:readSavedGoogleAdsHubCampaignRecoveryStatus/);
});
