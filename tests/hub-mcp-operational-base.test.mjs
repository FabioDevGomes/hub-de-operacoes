import test from 'node:test';
import assert from 'node:assert/strict';
import { projectOperationalBase } from '../src/hub-mcp/operational-base.mjs';
import { CampaignAnalysisDomain } from '../src/hub-mcp/campaign-analysis-domain.mjs';

test('ponte consulta o Diário projetado das capturas da API sem alterar a base salva', () => {
  const base = { manifesto_atual: {}, campanhas: [{ id: 'c1', nome_mcc: 'Campanha', status: 'ativa' }], diario: [] };
  const before = structuredClone(base);
  const db = {
    operationalProjection: input => structuredClone(input),
    googleAdsApiOperationalProjection: input => ({ ...input, diario: [{ campanha_id: 'c1', data: '2026-12-01', celulas: { C: { value: 24 } } }] }),
  };
  const projected = projectOperationalBase(base, db, 'api');
  const result = CampaignAnalysisDomain.getCampaignDailyHistory(projected, { campaigns: [{ name: 'Campanha' }] });
  assert.equal(result.campaigns[0].summary.google_clicks.total, 24);
  assert.equal(result.campaigns[0].diary.observed_days, 1);
  assert.deepEqual(base, before);
  assert.equal(projectOperationalBase(base, db, 'mcc').diario.length, 0);
  assert.throws(() => projectOperationalBase(base, {}, 'api'), /projeção operacional/);
});

test('diagnóstico de origem só aparece quando solicitado', () => {
  const base = { campanhas: [{ id: '1', nome_mcc: 'Campanha', apiSnapshotOnly: true }], diario: [], manifesto_atual: { campanhas: [{ nome_campanha_exato: 'Campanha', apiSnapshotOnly: true }] } };
  assert.equal(CampaignAnalysisDomain.searchCampaigns(base, { query: 'Campanha' }).campaigns[0].diagnostic, undefined);
  const item = CampaignAnalysisDomain.searchCampaigns(base, { query: 'Campanha', include_diagnostics: true }).campaigns[0];
  assert.equal(item.diagnostic.snapshot_only, true);
  assert.deepEqual(item.diagnostic.source_snapshot_only, [true]);
});
