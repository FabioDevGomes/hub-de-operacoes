import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/overview/gurumedia-pause-sales.js';

const now = Date.parse('2026-12-06T12:00:00Z');
const campaign = { campaignId: '1', c: { nome_campanha_exato: 'Produto 01 (GM-BB-US)', data_inicio_confirmada: '2026-12-01' }, googleAdsCampaignAction: { mappingStatus: 'mapped' } };
const report = { available: true, hasSaleDetails: true, byCampaignId: new Map(), startDate: '2026-12-01', endDate: '2026-12-06', generatedAtUtc: '2026-12-06T11:59:00Z' };
const check = (row = campaign, data = report, time = now) => globalThis.HubGuruMediaPauseSales.status(row, data, '2026-12-06', time);

test('pausa GuruMedia usa venda atribuída ao Tracking e não conversões Google Ads', () => {
  assert.equal(check({...campaign, consolidatedTotals: { conversions: 1 }}), 'none');
  assert.equal(check(campaign, {...report, byCampaignId: new Map([['1', { sales: [{ saleKey: 'a' }, { saleKey: 'b' }] }]])}), 'sale');
  assert.equal(check({...campaign, c: {...campaign.c, nome_campanha_exato: 'Produto (CB-BB-US)'}}), 'other');
});

test('cobertura incompleta ou desatualizada não prova ausência de venda', () => {
  for (const changed of [{ available: false }, {hasSaleDetails: false}, { saleDetailsTruncated: true }, { unresolvedCallbacks: 1 }, { unmatchedLocalCampaignCount: 1 }, { unattributedSales: 1 }, { startDate: '2026-12-02' }, { endDate: '2026-12-05' }, { generatedAtUtc: '2026-12-06T11:54:00Z' }]) {
    assert.equal(check(campaign, {...report, ...changed}), 'unknown', JSON.stringify(changed));
  }
  assert.equal(check({...campaign, googleAdsCampaignAction: {} }), 'unknown');
  assert.equal(check({...campaign, campaignId: ''}), 'unknown');
});
