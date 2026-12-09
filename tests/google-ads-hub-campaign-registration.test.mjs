import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const today = '2026-10-30';
const now = `${today}T15:00:00.000Z`;
class FixedDate extends Date {
  constructor(value) { super(value === undefined ? now : value); }
}
const context = vm.createContext({ window: {}, structuredClone, Date: FixedDate });
for (const path of [
  'src/google-ads/google-ads-config-domain.js',
  'src/database.js',
  'src/overview-domain.js',
  'src/overview/cards-domain.js',
]) vm.runInContext(await readFile(new URL(`../${path}`, import.meta.url), 'utf8'), context);
const { CampaignDatabase: db, OverviewDomain, OverviewCardsDomain } = context.window;
const managerCustomerId = '1111111111';
const customerId = '2222222222';
const campaignId = '12345';
const campaignName = '30/10 - Campanha Search criada no Hub';

function createdCampaign(overrides = {}) {
  return {
    managerCustomerId,
    customerId,
    campaignId,
    campaignName,
    accountName: 'Conta sintética',
    status: 'PAUSED',
    source: 'created',
    verified: true,
    ...overrides,
  };
}

function baseWithUnmappedCapture() {
  const base = db.create();
  base.atualizado_em = now;
  base.manifesto_atual = {
    separacao_temporal: {
      D_zero: { datas_detectadas: [today] },
      D_menos_1: { datas_detectadas: ['2026-10-29'] },
    },
    campanhas: [],
  };
  base.google_ads_api_daily_captures = [{
    captureSchemaVersion: 4,
    managerCustomerId,
    customerId,
    accountName: 'Conta sintética',
    date: today,
    timeZone: 'America/Sao_Paulo',
    businessTimeZone: 'America/Sao_Paulo',
    businessDate: today,
    currencyCode: 'BRL',
    capturedAtUtc: now,
    coverageStatus: 'rows_returned',
    queryComplete: true,
    rows: [{
      campaignInternalId: null,
      campaignId,
      campaignName,
      campaignStatus: 'PAUSED',
      mappingStatus: 'unmapped',
      impressions: 23,
      clicks: 5,
      conversions: 0,
      costMicros: 0,
    }],
  }];
  base.google_ads_api_capture_snapshots = [{
    id: 'snapshot-local',
    completedAtUtc: now,
    periodType: 'D0',
    accounts: [{
      managerCustomerId,
      customerId,
      accountName: 'Conta sintética',
      date: today,
      timeZone: 'America/Sao_Paulo',
      queryComplete: true,
      configurationComplete: true,
      configurationGeneratedAtUtc: now,
      campaigns: [{
        campaignId,
        campaignName,
        campaignStatus: 'PAUSED',
        campaignInternalId: null,
        mappingStatus: 'unmapped',
        impressions: 23,
        clicks: 5,
      }],
    }],
  }];
  base.google_ads_api_change_history = [{
    id: 'history-local',
    completedAtUtc: now,
    changes: [{ managerCustomerId, customerId, campaignId, campaignName, campaignInternalId: null, fields: [] }],
  }];
  return base;
}

test('reativação observada após pausa automática é registrada uma vez e mantém horário como observação', () => {
  const registered=db.syncGoogleAdsSnapshotCampaigns(baseWithUnmappedCapture(),{now}).base;
  const campaign=registered.campanhas[0],pauseAt='2026-10-30T14:00:00.000Z';
  campaign.pausa_confirmada_em=today;campaign.pausada_em=today;
  registered.observacoes_diario=[{campanha_id:campaign.id,data:today,texto:'',revisao:0,historico:[],eventos:[{id:'pause',tipo:'google_ads_auto_pause',ocorrido_em_utc:pauseAt}]}];
  registered.google_ads_api_capture_snapshots[0].accounts[0].campaigns[0].campaignStatus='ENABLED';
  const first=db.syncGoogleAdsSnapshotCampaigns(registered,{now}),second=db.syncGoogleAdsSnapshotCampaigns(first.base,{now});
  const events=second.base.observacoes_diario.flatMap(row=>row.eventos).filter(event=>event.tipo==='google_ads_reactivation_after_auto_pause');
  assert.equal(events.length,1);assert.equal(events[0].origem,'snapshot');assert.equal(events[0].ocorrido_em_utc,now);
  assert.equal(registered.campanhas[0].status,'pausada');
});

test('reativação confirmada pelo Hub registra evento vinculado à pausa sem duplicar', () => {
  const base=db.syncGoogleAdsSnapshotCampaigns(baseWithUnmappedCapture(),{now}).base,campaign=base.campanhas[0];
  base.observacoes_diario=[{campanha_id:campaign.id,data:today,texto:'',revisao:0,historico:[],eventos:[{id:'pause',tipo:'google_ads_auto_pause',ocorrido_em_utc:'2026-10-30T14:00:00.000Z'}]}];
  const input={campaignId:campaign.id,googleCampaignId:campaignId,managerCustomerId,customerId,status:'ENABLED',verifiedAtUtc:now};
  const first=db.recordGoogleAdsManualCampaignStatus(base,input,now),second=db.recordGoogleAdsManualCampaignStatus(first,input,now);
  const events=second.observacoes_diario.flatMap(row=>row.eventos).filter(event=>event.tipo==='google_ads_reactivation_after_auto_pause');
  assert.equal(events.length,1);assert.equal(events[0].origem,'hub');
});

test('cadastra campanhas de snapshot D0 completo automaticamente e sem duplicar', () => {
  const base = baseWithUnmappedCapture();
  const before = JSON.stringify(base);
  const first = db.syncGoogleAdsSnapshotCampaigns(base, { now });

  assert.equal(first.changed, true);
  assert.equal(first.registeredCount, 1);
  assert.equal(first.linkedCount, 0);
  assert.equal(first.conflicts.length, 0);
  assert.equal(JSON.stringify(base), before, 'o helper não altera a base recebida');
  assert.equal(first.base.campanhas.length, 1);
  const campaign = first.base.campanhas[0];
  assert.equal(campaign.id, `cmp_gads_${managerCustomerId}_${customerId}_${campaignId}`);
  assert.equal(campaign.google_ads_campaign_id, campaignId);
  assert.equal(campaign.google_ads_campaign_origem, 'google_ads_api_snapshot');
  assert.equal(campaign.apiSnapshotOnly, true);
  assert.equal(campaign.nome_exibicao, campaignName);
  assert.equal(campaign.conta_id, '222-222-2222');
  assert.equal(campaign.mcc_id, '111-111-1111');
  assert.equal(campaign.status, 'pausada');
  assert.equal(first.base.google_ads_api_daily_captures[0].rows[0].campaignInternalId, campaign.id);
  assert.equal(first.base.google_ads_api_daily_captures[0].rows[0].mappingStatus, 'mapped');
  assert.equal(first.base.google_ads_api_capture_snapshots[0].accounts[0].campaigns[0].campaignInternalId, campaign.id);
  assert.equal(first.base.google_ads_api_change_history[0].changes[0].campaignInternalId, campaign.id);
  assert.equal(JSON.stringify(first.base.diario), JSON.stringify(base.diario), 'o Diário MCC continua intacto');
  assert.equal(JSON.stringify(first.base.manifesto_atual), JSON.stringify(base.manifesto_atual), 'o manifesto MCC continua intacto');

  const second = db.syncGoogleAdsSnapshotCampaigns(first.base, { now });
  assert.equal(second.changed, false);
  assert.equal(second.registeredCount, 0);
  assert.equal(second.base.campanhas.length, 1);
});

test('vincula campanha local única preservando campos manuais e ignora snapshots incompletos', () => {
  const base = baseWithUnmappedCapture();
  base.campanhas = [{
    id: 'campaign-local',
    nome_mcc: campaignName,
    nome_exibicao: 'Nome definido manualmente',
    conta_id: '222-222-2222',
    mcc_id: '111-111-1111',
    status: 'historico',
    roi_minimo: 87,
  }];
  const linked = db.syncGoogleAdsSnapshotCampaigns(base, { now });
  assert.equal(linked.registeredCount, 0);
  assert.equal(linked.linkedCount, 1);
  assert.equal(linked.base.campanhas.length, 1);
  assert.equal(linked.base.campanhas[0].id, 'campaign-local');
  assert.equal(linked.base.campanhas[0].google_ads_campaign_id, campaignId);
  assert.equal(linked.base.campanhas[0].nome_exibicao, 'Nome definido manualmente');
  assert.equal(linked.base.campanhas[0].status, 'historico');
  assert.equal(linked.base.campanhas[0].roi_minimo, 87);

  const incomplete = baseWithUnmappedCapture();
  incomplete.google_ads_api_capture_snapshots[0].accounts[0].configurationComplete = false;
  const ignored = db.syncGoogleAdsSnapshotCampaigns(incomplete, { now });
  assert.equal(ignored.changed, false);
  assert.equal(ignored.base.campanhas.length, 0);
});

test('vincula campanha confirmada pelo Hub às capturas salvas e projeta impressões/cliques em D0', () => {
  const base = baseWithUnmappedCapture();
  const before = JSON.stringify(base);
  const linked = db.registerGoogleAdsHubCreatedCampaigns(base, [createdCampaign()], {
    source: 'verified_create_response', now,
  });

  assert.equal(linked.registeredCount, 1);
  assert.equal(linked.linkedCaptureCount, 1);
  assert.equal(linked.linkedSnapshotCount, 1);
  assert.equal(linked.linkedHistoryCount, 1);
  assert.equal(linked.conflicts.length, 0);
  assert.equal(JSON.stringify(base), before, 'o helper trabalha numa cópia e preserva a base recebida');
  assert.equal(linked.base.google_ads_api_daily_captures[0].rows[0].mappingStatus, 'mapped');
  assert.equal(linked.base.google_ads_api_daily_captures[0].rows[0].impressions, 23);
  assert.equal(linked.base.google_ads_api_daily_captures[0].rows[0].clicks, 5);

  const campaign = linked.base.campanhas[0];
  assert.equal(campaign.google_ads_campaign_id, campaignId);
  assert.equal(campaign.conta_id, '222-222-2222');
  assert.equal(campaign.mcc_id, '111-111-1111');
  const projected = db.googleAdsApiOperationalProjection(linked.base);
  const source = projected.manifesto_atual.campanhas.find(row => row.nome_campanha_exato === campaignName);
  const dailyByCampaign = new Map([[campaign.id, projected.diario.filter(row => row.campanha_id === campaign.id)]]);
  const table = OverviewDomain.campaignD0Totals(source, {
    dates: { d0: today }, stored: campaign, dailyByCampaign, useOperationalDate: true,
  });
  const cards = OverviewCardsDomain.create(projected, {
    computedAt: now,
    operationalSourceMode: 'api',
    periodDates: { d0: today, d1: '2026-10-29' },
  });
  assert.equal(table.impressions, 23);
  assert.equal(table.clicks, 5);
  assert.equal(cards.summary.d0.impressions.value, 23);
  assert.equal(cards.summary.d0.clicks.value, 5);

  const pausedBase = db.create();
  pausedBase.campanhas.push({id:'paused-api-campaign',nome_mcc:campaignName,nome_exibicao:campaignName,conta_id:customerId,mcc_id:managerCustomerId,google_ads_campaign_id:campaignId,status:'pausada',pausa_confirmada_em:today,status_origem:'google_ads_auto_pause'});
  pausedBase.google_ads_api_daily_captures.push({
    captureSchemaVersion:4, managerCustomerId, customerId, date:'2026-10-27',
    currencyCode:'USD', timeZone:'America/Sao_Paulo', exchangeRateUsdBrl:5,
    capturedAtUtc:'2026-10-27T15:00:00.000Z', coverageStatus:'rows_returned', queryComplete:true,
    rows:[{campaignInternalId:campaign.id,campaignId,campaignName,mappingStatus:'mapped',impressions:9,clicks:2,conversions:0,costMicros:1_000_000}],
  });
  const pausedProjection = db.googleAdsApiOperationalProjection(pausedBase);
  assert.equal(pausedProjection.diario.some(item => item.campanha_id === campaign.id && item.data === '2026-10-27'), false,
    'captura da API não acrescenta linhas depois da pausa confirmada');
});

test('métricas diárias da API identificam a primeira retomada após pausa e reabrem o Diário', () => {
  const pausedBase = db.create();
  const internalId = 'paused-api-campaign';
  pausedBase.campanhas.push({
    id: internalId, nome_mcc: campaignName, nome_exibicao: campaignName,
    conta_id: '222-222-2222', mcc_id: '111-111-1111', google_ads_campaign_id: campaignId,
    status: 'ativa', pausa_confirmada_em: '2026-10-28', status_origem: 'google_ads_auto_pause',
    ultima_aparicao: '2026-10-30',
  });
  const capture = (date, impressions, clicks) => ({
    captureSchemaVersion: 4, managerCustomerId, customerId, date, currencyCode: 'USD',
    timeZone: 'America/Sao_Paulo', exchangeRateUsdBrl: 5, capturedAtUtc: `${date}T15:00:00.000Z`,
    coverageStatus: 'rows_returned', queryComplete: true,
    rows: [{ campaignInternalId: internalId, campaignId, campaignName, mappingStatus: 'mapped',
      impressions, clicks, conversions: 0, costMicros: clicks * 1_000_000 }],
  });
  pausedBase.google_ads_api_daily_captures.push(capture('2026-10-29', 4, 1), capture('2026-10-30', 0, 0));

  const window = db.campaignDiaryStatusWindow(pausedBase, internalId);
  assert.equal(window.pauseConfirmedAt, '2026-10-28');
  assert.equal(window.reactivatedAt, '2026-10-29', 'última aparição não substitui a primeira data de atividade observada');
  assert.equal(db.campaignDiaryDateAllowed(pausedBase, internalId, '2026-10-28'), true, 'o dia da pausa permanece inclusivo');
  assert.equal(db.campaignDiaryDateAllowed(pausedBase, internalId, '2026-10-29'), true);

  const projected = db.googleAdsApiOperationalProjection(pausedBase);
  const rows = projected.diario.filter(item => item.campanha_id === internalId).sort((a, b) => a.data.localeCompare(b.data));
  assert.deepEqual(rows.map(item => item.data), ['2026-10-29', '2026-10-30']);
  assert.equal(rows[0].celulas.B.value, 4);
  assert.equal(rows[0].celulas.C.value, 1);
  assert.equal(rows[1].celulas.B.value, 0, 'dia consultado após a retomada preserva zero confirmado');
});

test('atividade no dia da pausa não comprova retomada e não abre dias posteriores', () => {
  const base=db.create(),id='paused-same-day';
  base.campanhas.push({id,nome_mcc:campaignName,nome_exibicao:campaignName,conta_id:customerId,mcc_id:managerCustomerId,google_ads_campaign_id:campaignId,status:'pausada',pausa_confirmada_em:'2026-10-28'});
  base.google_ads_api_daily_captures.push({captureSchemaVersion:4,managerCustomerId,customerId,date:'2026-10-28',currencyCode:'USD',timeZone:'America/Sao_Paulo',capturedAtUtc:'2026-10-28T15:00:00Z',coverageStatus:'rows_returned',queryComplete:true,rows:[{campaignInternalId:id,campaignId,campaignName,mappingStatus:'mapped',impressions:2,clicks:1}]});
  const state=db.campaignDiaryStatusWindow(base,id);
  assert.equal(state.pauseConfirmedAt,'2026-10-28');
  assert.equal(state.reactivatedAt,null);
  assert.equal(db.campaignDiaryDateAllowed(base,id,'2026-10-29'),false);
});

test('o ID verificado da API mapeia capturas futuras sem depender apenas do nome', () => {
  const base = db.create();
  base.manifesto_atual = { campanhas: [], separacao_temporal: {} };
  const linked = db.registerGoogleAdsHubCreatedCampaigns(base, [createdCampaign()], {
    source: 'verified_create_response', now,
  });
  const report = {
    managerCustomerId,
    customerId,
    accountName: 'Conta sintética',
    dateFrom: today,
    dateTo: today,
    currencyCode: 'BRL',
    timeZone: 'America/Sao_Paulo',
    generatedAtUtc: now,
    rows: [{
      date: today,
      campaignId,
      campaignName,
      campaignStatus: 'PAUSED',
      channelType: 'SEARCH',
      impressions: 31,
      clicks: 7,
      costMicros: 0,
      conversions: 0,
      conversionsValue: 0,
    }],
  };
  const saved = db.saveGoogleAdsDailyCaptures(linked.base, [report], {
    todayByAccount: { [customerId]: today },
    dateFromByAccount: { [customerId]: today },
    now,
  });
  const row = saved.base.google_ads_api_daily_captures.find(item => item.date === today).rows[0];
  assert.equal(row.campaignInternalId, linked.base.campanhas[0].id);
  assert.equal(row.mappingStatus, 'mapped');
  assert.equal(row.impressions, 31);
  assert.equal(row.clicks, 7);
});

test('recupera 12 campanhas dos lotes locais de forma idempotente sem confiar em itens não criados', () => {
  const base = db.create();
  const batch = Array.from({ length: 12 }, (_, index) => createdCampaign({
    customerId: String(2220000000 + index),
    campaignId: String(50000 + index),
    campaignName: `30/10 - Campanha ${index + 1}`,
    status: index === 0 ? 'ENABLED' : 'PAUSED',
    verified: undefined,
  }));
  const first = db.registerGoogleAdsHubCreatedCampaigns(base, batch, { source: 'saved_hub_batch', now });
  assert.equal(first.registeredCount, 12);
  assert.equal(first.base.campanhas.length, 12);
  assert.equal(first.base.campanhas[0].status, 'ativa', 'lotes locais podem conter campanha que já foi ativada');
  const second = db.registerGoogleAdsHubCreatedCampaigns(first.base, batch, { source: 'saved_hub_batch', now });
  assert.equal(second.registeredCount, 0);
  assert.equal(second.alreadyRegisteredCount, 12);
  assert.equal(second.changed, false);
  const recoveryStatus = db.googleAdsHubCampaignRecoveryStatus(first.base, batch);
  assert.equal(recoveryStatus.totalCount, 12);
  assert.equal(recoveryStatus.pendingCampaigns.length, 0, 'campanhas com ID, nome, conta e MCC idênticos não devem ser oferecidas novamente');
  assert.equal(recoveryStatus.alreadyRegisteredCount, 12);

  const rejected = db.registerGoogleAdsHubCreatedCampaigns(base, [
    createdCampaign({ status: 'REMOVED' }),
  ], { source: 'saved_hub_batch', now });
  assert.equal(rejected.changed, false);
  assert.equal(rejected.base.campanhas.length, 0);
  assert.equal(rejected.conflicts.length, 1);
});

test('campanha manual verificada associa base e capturas sem duplicar ou alterar histórico', () => {
  const base = baseWithUnmappedCapture();
  const existing = createdCampaign({ source: 'existing', verified: undefined });
  const first = db.registerGoogleAdsHubCreatedCampaigns(base, [existing], { source: 'saved_hub_batch', now });
  assert.equal(first.registeredCount, 1);
  assert.equal(first.base.campanhas[0].google_ads_campaign_origem, 'hub_associated');
  assert.equal(first.base.campanhas[0].google_ads_campaign_id, campaignId);
  assert.equal(first.base.campanhas[0].status, 'pausada');
  assert.equal(first.linkedCaptureCount > 0, true);
  const second = db.registerGoogleAdsHubCreatedCampaigns(first.base, [existing], { source: 'saved_hub_batch', now });
  assert.equal(second.registeredCount, 0);
  assert.equal(second.alreadyRegisteredCount, 1);
  assert.equal(second.changed, false);
  const untrusted = db.registerGoogleAdsHubCreatedCampaigns(base, [existing], { source: 'verified_create_response', now });
  assert.equal(untrusted.registeredCount, 0);
  assert.equal(untrusted.conflicts.length, 1);
});

test('conta como pendente uma campanha cujo ID existe localmente com identidade diferente', () => {
  const base = db.create();
  const batch = [createdCampaign(), createdCampaign({ campaignId: '54321', campaignName: 'Outra campanha' })];
  const first = db.registerGoogleAdsHubCreatedCampaigns(base, batch.slice(0, 1), { source: 'saved_hub_batch', now });
  const changedIdentity = db.create();
  changedIdentity.campanhas = first.base.campanhas.map(campaign => ({ ...campaign, nome_mcc: 'Nome diferente' }));
  const status = db.googleAdsHubCampaignRecoveryStatus(changedIdentity, batch);
  assert.equal(status.totalCount, 2);
  assert.deepEqual(Array.from(status.pendingCampaigns, campaign => campaign.campaignId), ['12345', '54321']);
  assert.equal(status.alreadyRegisteredCount, 0);
});

test('não escolhe entre registros locais ambíguos com mesmo nome, conta e MCC', () => {
  const base = db.create();
  base.campanhas = [
    { id: 'local-a', nome_mcc: campaignName, nome_exibicao: campaignName, conta_id: '222-222-2222', mcc_id: '111-111-1111', status: 'historico' },
    { id: 'local-b', nome_mcc: campaignName, nome_exibicao: campaignName, conta_id: '222-222-2222', mcc_id: '111-111-1111', status: 'historico' },
  ];
  const before = JSON.stringify(base);
  const result = db.registerGoogleAdsHubCreatedCampaigns(base, [createdCampaign({ verified: undefined })], {
    source: 'saved_hub_batch', now,
  });
  assert.equal(result.changed, false);
  assert.match(result.conflicts[0], /mais de um registro local/);
  assert.equal(JSON.stringify(result.base), before);
});
