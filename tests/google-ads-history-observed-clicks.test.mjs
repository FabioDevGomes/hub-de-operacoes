import { test } from 'node:test';
import assert from 'node:assert/strict';
import { observedClicksWithoutBaseline, observedClickIndicator, isConfirmedFirstCampaignClick } from '../src/google-ads/google-ads-history-observed-clicks.mjs';

test('pontos mostram o total de cliques observados, limitado a cinco com indicador de excesso', () => {
  assert.deepEqual(observedClickIndicator([{ clicks: 1 }, { clicks: 1 }]), { total: 2, dots: 2, overflow: false });
  assert.deepEqual(observedClickIndicator([{ clicks: 3 }, { clicks: 4 }]), { total: 7, dots: 5, overflow: true });
  assert.deepEqual(observedClickIndicator([{ clicks: null }, { clicks: -1 }]), { total: 0, dots: 0, overflow: false });
});

test('exibe apenas cliques disponíveis nas contas sem referência, sem alterar os registros', () => {
  const record = { comparisonBaselines: [{ managerCustomerId: '123', customerId: '6244' }] };
  const snapshot = { accounts: [
    { managerCustomerId: '123', customerId: '6497', campaigns: [{ campaignId: '15', metricsAvailable: true, clicks: 1 }, { campaignId: '16', metricsAvailable: true, clicks: 0 }, { campaignId: '17', metricsAvailable: false, clicks: 3 }] },
    { managerCustomerId: '123', customerId: '6244', campaigns: [{ campaignId: '10', metricsAvailable: true, clicks: 2 }] },
  ] };
  const before = JSON.stringify({ record, snapshot });
  const rows = observedClicksWithoutBaseline(record, snapshot);
  assert.deepEqual(rows.map(row => [row.customerId, row.campaignId, row.clicks]), [['6497', '15', 1]]);
  assert.equal(JSON.stringify({ record, snapshot }), before);
  assert.deepEqual(observedClicksWithoutBaseline({}, snapshot), []);
});

test('primeiro clique exige início confirmado e todos os dias anteriores fechados com zero', () => {
  const campaign = { campaignInternalId: 'id', campaignName: 'Campanha exata', customerId: '1234566497', managerCustomerId: '1234567890', date: '2026-11-30', clicks: 1 };
  const comparison = { campaigns: [{ id: 'id', nome_mcc: 'Campanha exata', conta_id: '1234566497', mcc_id: '1234567890', data_inicio_confirmada: '2026-11-29' }], dailyRows: [{ campanha_id: 'id', data: '2026-11-29', periodos: ['d1'], celulas: { C: { value: 0 } } }] };
  assert.equal(isConfirmedFirstCampaignClick(campaign, comparison), true);
  assert.equal(isConfirmedFirstCampaignClick({ ...campaign, clicks: 2 }, comparison), false);
  assert.equal(isConfirmedFirstCampaignClick(campaign, { ...comparison, dailyRows: [] }), false);
  assert.equal(isConfirmedFirstCampaignClick(campaign, { ...comparison, dailyRows: [{ ...comparison.dailyRows[0], periodos: ['d0'] }] }), false);
  assert.equal(isConfirmedFirstCampaignClick(campaign, { ...comparison, dailyRows: [{ ...comparison.dailyRows[0], celulas: { C: { value: 1 } } }] }), false);
  assert.equal(isConfirmedFirstCampaignClick(campaign, { ...comparison, campaigns: [{ ...comparison.campaigns[0], data_inicio_confirmada: null }] }), false);
  assert.equal(isConfirmedFirstCampaignClick({ ...campaign, customerId: '9999996497' }, comparison), false);
});
