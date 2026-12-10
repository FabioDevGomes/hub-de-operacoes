const SETTINGS_KEY = 'hub:google-ads:auto-pause-reference-competitor-settings:v1';
const LEGACY_SETTINGS_KEY = 'hub:google-ads:auto-pause-minimum-product-performance-settings:v1';
const ENABLED_KEY = 'hub:google-ads:auto-pause-reference-competitor:v1';
const SNAPSHOT_RETENTION_KEY = 'hub:google-ads:capture-snapshot-retention:v1';
const LEGACY_SNAPSHOT_RETENTION_KEY = 'hub:google-ads:capture-history-display-limit:v1';
const STATUS_OVERRIDE_PREFIX = 'hub:google-ads:campaign-action-status-override:v1:';
const EXCEPTIONS_KEY = 'hub:google-ads:auto-pause-campaign-exceptions:v1';

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const timestamp = Date.parse(`${value}T00:00:00.000Z`);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value;
}

function comparable(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');
}

function campaignMarket(name) {
  const match = String(name || '').match(/\(([^()]*)\)/);
  if (!match) return null;
  const tags = match[1].toUpperCase().split('-').map(value => value.trim());
  if (tags.length < 3 || !tags[0] || !tags[1]) return null;
  const countries = tags.slice(2).flatMap(tag => tag.split(/[\/,\s]+/).filter(Boolean)).filter(tag => tag !== 'SCA');
  if (countries.length === 1 && ['WORLD', 'MUNDO'].includes(countries[0])) return 'WORLD';
  if (!countries.length || countries.some(code => !/^[A-Z]{2}$/.test(code) || ['ZZ', 'XX', 'UN', 'EU'].includes(code))) return null;
  const normalized = countries.map(code => code === 'UK' ? 'GB' : code);
  if (new Set(normalized).size !== normalized.length) return null;
  try {
    const names = new Intl.DisplayNames(['en'], {type: 'region'});
    if (normalized.some(code => names.of(code) === code)) return null;
  } catch { return null; }
  return normalized.sort().join('/');
}

function productIdentity(campaign, campaignName, getProductName) {
  let name = '';
  try { name = String(getProductName?.(campaign) || '').trim(); } catch {}
  if (!name) {
    name = String(campaign?.nome_exibicao || campaign?.nome_mcc || campaignName || '')
      .replace(/^\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?\s*(?:[–—-]\s*)?/, '')
      .split(' (')[0].trim();
    name = name.replace(/\s+[–—-]\s+(?:US\$|U\$|USD|R\$|BRL|C\$|CAD|A\$|AUD|€|EUR|£|GBP)\s*\d[\d.,]*.*$/i, '')
      .replace(/\s+\d{1,3}(?:[.,]\d+)?%\s*$/i, '').trim();
  }
  const base = name.replace(/\s+(?:(?:var(?:iação)?|campanha)\s*)?#?0*\d{1,3}b?$/i, '').trim() || name || 'Produto não identificado';
  return {key: comparable(base), label: base};
}

function settingsFrom(storage) {
  const defaults = {referenceImpressions: 100, referenceClicks: 1, competitorMinImpressions: 0, maxPausesPerProductPerSnapshot: 1};
  let saved = null;
  try { saved = JSON.parse(storage?.getItem(SETTINGS_KEY) || 'null'); } catch {}
  if (!saved) try { saved = JSON.parse(storage?.getItem(LEGACY_SETTINGS_KEY) || 'null'); } catch {}
  const setting = (key, minimum) => {
    const value = Number(saved?.[key]);
    return Number.isSafeInteger(value) && value >= minimum ? value : defaults[key];
  };
  let enabled = false;
  try { enabled = storage?.getItem(ENABLED_KEY) === 'active'; } catch {}
  return {
    referenceImpressions: setting('referenceImpressions', 0),
    referenceClicks: setting('referenceClicks', 0),
    competitorMinImpressions: setting('competitorMinImpressions', 0),
    maxPausesPerProductPerSnapshot: setting('maxPausesPerProductPerSnapshot', 1),
    enabled,
  };
}

function snapshotRetentionLimit(storage) {
  try {
    const saved = storage?.getItem(SNAPSHOT_RETENTION_KEY);
    const value = saved == null ? storage?.getItem(LEGACY_SNAPSHOT_RETENTION_KEY) : saved;
    if (value == null || value === '') return 10;
    const raw = Number(value);
    return Number.isInteger(raw) ? Math.max(1, Math.min(100, raw)) : 10;
  } catch { return 10; }
}

function effectiveStatus(storage, account, campaign) {
  const capturedStatus = String(campaign?.campaignStatus || '').toUpperCase() || null;
  const managerCustomerId = normalizedId(account?.managerCustomerId), customerId = normalizedId(account?.customerId);
  const campaignId = String(campaign?.campaignId || '');
  if (!/^\d{10}$/.test(managerCustomerId) || !/^\d{10}$/.test(customerId) || !/^[1-9]\d{0,19}$/.test(campaignId)) return {capturedStatus, effectiveStatus:capturedStatus, overrideApplied:false};
  let saved = null;
  try { saved = JSON.parse(storage?.getItem(`${STATUS_OVERRIDE_PREFIX}${managerCustomerId}:${customerId}:${campaignId}`) || 'null'); } catch {}
  if (!saved || saved.managerCustomerId !== managerCustomerId || saved.customerId !== customerId || saved.campaignId !== campaignId || !['ENABLED','PAUSED','REMOVED'].includes(saved.status) || !Number.isFinite(Date.parse(saved.verifiedAtUtc || ''))) return {capturedStatus, effectiveStatus:capturedStatus, overrideApplied:false};
  const observedAt = Date.parse(campaign?.observedAt || account?.configurationGeneratedAtUtc || account?.captureCapturedAtUtc || ''), overrideAt = Date.parse(saved.verifiedAtUtc);
  if (Number.isFinite(observedAt) && observedAt > overrideAt) return {capturedStatus, effectiveStatus:capturedStatus, overrideApplied:false};
  return {capturedStatus, effectiveStatus:saved.status, overrideApplied:true};
}

function excludesReferenceRule(storage, campaignInternalId) {
  try {
    const exclusions = JSON.parse(storage?.getItem(EXCEPTIONS_KEY) || '{}');
    const values = exclusions && typeof exclusions === 'object' && !Array.isArray(exclusions) ? exclusions[String(campaignInternalId || '')] : null;
    return Array.isArray(values) && values.some(value => value === 'reference_competitor' || value === 'minimum_product_performance');
  } catch { return false; }
}

function normalizedId(value) { return String(value || '').replace(/\D/g, ''); }

function metric(value) {
  if (value == null || value === '') return null;
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 0 ? number : null;
}

function accountKey(account) {
  return `${normalizedId(account?.managerCustomerId)}:${normalizedId(account?.customerId)}`;
}

function validCampaignMetrics(campaign) {
  return campaign?.metricsAvailable === true && metric(campaign.impressions) != null && metric(campaign.clicks) != null;
}

function diaryComparisonMetrics(base, campaignId) {
  const byDate = new Map();
  for (const row of base.diario || []) {
    if (String(row?.campanha_id || '') !== campaignId || !validDate(row?.data)) continue;
    const impressions = metric(row?.celulas?.B?.value), clicks = metric(row?.celulas?.C?.value);
    if (impressions != null || clicks != null) byDate.set(row.data, {impressions, clicks});
  }
  let impressions = 0, clicks = 0, impressionDays = 0, clickDays = 0;
  for (const value of byDate.values()) {
    if (value.impressions != null) { impressions += value.impressions; impressionDays++; }
    if (value.clicks != null) { clicks += value.clicks; clickDays++; }
  }
  return {
    impressions: impressionDays && Number.isSafeInteger(impressions) ? impressions : null,
    clicks: clickDays && Number.isSafeInteger(clicks) ? clicks : null,
    impressionDays, clickDays,
  };
}

function consolidatedMetrics(base, campaignId, campaignIdGoogle, managerId, customerId, snapshots) {
  const byDate = new Map();
  const latestByDate = new Map();
  let lastDate = '';
  for (const snapshot of snapshots) {
    for (const account of snapshot.accounts || []) {
      if (accountKey(account) !== `${managerId}:${customerId}` || account.queryComplete !== true || account.configurationComplete !== true || !validDate(account.date)) continue;
      const entry = (account.campaigns || []).find(item => String(item.campaignInternalId || '') === campaignId && String(item.campaignId || '') === campaignIdGoogle && item.mappingStatus === 'mapped');
      if (!validCampaignMetrics(entry)) continue;
      if (lastDate && account.date < lastDate) return {impressions:null, clicks:null, impressionDays:0, clickDays:0, error:'A data D0 recuou entre capturas; a série não é confiável.'};
      const current = latestByDate.get(account.date);
      if (!current || Date.parse(snapshot.completedAtUtc) > Date.parse(current.completedAtUtc)) latestByDate.set(account.date, {completedAtUtc:snapshot.completedAtUtc, impressions:metric(entry.impressions), clicks:metric(entry.clicks)});
      lastDate = account.date;
    }
  }
  for (const [date, value] of latestByDate) byDate.set(date, value);
  let impressions = 0, clicks = 0, impressionDays = 0, clickDays = 0;
  for (const value of byDate.values()) {
    if (value.impressions != null) { impressions += value.impressions; impressionDays++; }
    if (value.clicks != null) { clicks += value.clicks; clickDays++; }
  }
  return {
    impressions: Number.isSafeInteger(impressions) ? impressions : null,
    clicks: Number.isSafeInteger(clicks) ? clicks : null,
    impressionDays, clickDays,
  };
}

function localSaleFound(base, campaignId, consolidated) {
  if ((base.vendas_provisorias || []).some(sale => String(sale?.campanha_id || '') === campaignId && sale.status !== 'cancelada')) return true;
  if ((base.diario || []).some(row => {
    if (String(row?.campanha_id || '') !== campaignId) return false;
    const value = Number(row?.celulas?.F?.value);
    return Number.isFinite(value) && value > 0;
  })) return true;
  const conversions = Number(consolidated?.conversions);
  return Number.isFinite(conversions) && conversions > 0;
}

export function diagnoseReferenceCompetitorPauseRule({base, storage, campaignQuery = '', limit = 100, offset = 0, getProductName} = {}) {
  if (!base || !Array.isArray(base.campanhas) || !Array.isArray(base.diario)) throw new Error('A base operacional local está indisponível.');
  if (!Number.isInteger(limit) || limit < 1 || limit > 100 || !Number.isInteger(offset) || offset < 0) throw new Error('Paginação inválida.');
  if (typeof campaignQuery !== 'string' || campaignQuery.length > 253) throw new Error('Filtro de campanha inválido.');

  const settings = settingsFrom(storage), query = comparable(campaignQuery);
  const snapshots = (Array.isArray(base.google_ads_api_capture_snapshots) ? base.google_ads_api_capture_snapshots : [])
    .filter(item => item?.periodType === 'D0' && Array.isArray(item.accounts) && Number.isFinite(Date.parse(item.completedAtUtc || '')))
    .sort((a, b) => Date.parse(a.completedAtUtc) - Date.parse(b.completedAtUtc))
    .slice(-snapshotRetentionLimit(storage));
  const latest = snapshots.at(-1) || null;
  const campaignsById = new Map(base.campanhas.map(campaign => [String(campaign?.id || ''), campaign]));
  const latestItems = new Map();
  for (const account of latest?.accounts || []) for (const campaign of account.campaigns || []) {
    const id = String(campaign?.campaignInternalId || '');
    if (!id) continue;
    latestItems.set(id, {account, campaign});
  }

  const rows = [...latestItems.entries()].map(([internalId, {account, campaign}]) => {
    const stored = campaignsById.get(internalId) || null;
    const name = String(campaign.campaignName || stored?.nome_mcc || stored?.nome_exibicao || 'Campanha');
    const identity = productIdentity(stored, name, getProductName), market = campaignMarket(name);
    const groupKey = JSON.stringify([identity.key, market || `unknown:${internalId}`]);
    const managerId = normalizedId(account.managerCustomerId), customerId = normalizedId(account.customerId), googleCampaignId = String(campaign.campaignId || '');
    // Production validates the retained D0 series, then selects reference and
    // competitor from row.consolidatedTotals (the operational Diary projection).
    const snapshotTotals = stored ? consolidatedMetrics(base, internalId, googleCampaignId, managerId, customerId, snapshots) : {impressions:null, clicks:null, impressionDays:0, clickDays:0};
    const totals = stored ? diaryComparisonMetrics(base, internalId) : {impressions:null, clicks:null, impressionDays:0, clickDays:0};
    const statusState = effectiveStatus(storage, account, campaign);
    const status = statusState.effectiveStatus;
    const mappingValid = campaign.mappingStatus === 'mapped' && /^\d{10}$/.test(managerId) && /^\d{10}$/.test(customerId) && /^[1-9]\d{0,19}$/.test(googleCampaignId);
    const latestMetricsValid = validCampaignMetrics(campaign);
    const saleFound = stored ? localSaleFound(base, internalId, totals) : false;
    return {
      internalId, groupKey, product: identity.label, market,
      campaignName: name,
      accountSuffix: customerId.slice(-4) || null,
      hubStatus: String(stored?._status || stored?.status || '') || null,
      snapshotOnly: stored?.apiSnapshotOnly === true,
      savedApiStatus: statusState.capturedStatus,
      effectiveStatus:status,
      statusOverrideApplied:statusState.overrideApplied,
      accountDate: String(account.date || '') || null,
      captureCompletedAtUtc: String(latest?.completedAtUtc || '') || null,
      mappingStatus: String(campaign.mappingStatus || 'missing'),
      googleCampaignId: googleCampaignId || null,
      _mappingValid: campaign.mappingStatus === 'mapped' && /^\d{10}$/.test(managerId) && /^\d{10}$/.test(customerId) && /^[1-9]\d{0,19}$/.test(googleCampaignId),
      queryComplete: account.queryComplete === true,
      configurationComplete: account.configurationComplete === true,
      dailyImpressions: metric(campaign.impressions),
      dailyClicks: metric(campaign.clicks),
      consolidatedImpressions: totals.impressions,
      consolidatedClicks: totals.clicks,
      consolidatedObservedDays: {impressions:totals.impressionDays, clicks:totals.clickDays},
      metricSource: 'Diário operacional consolidado; snapshots D0 retidos validados separadamente',
      snapshotD0Totals: {impressions:snapshotTotals.impressions, clicks:snapshotTotals.clicks, observedDays:{impressions:snapshotTotals.impressionDays, clicks:snapshotTotals.clickDays}},
      snapshotSeriesError: snapshotTotals.error || null,
      diaryComparison: {impressions:totals.impressions, clicks:totals.clicks, observedDays:{impressions:totals.impressionDays, clicks:totals.clickDays}},
      saleFoundInLocalDiaryOrHubSales: saleFound,
      localSaleCheck: saleFound ? 'sale_found' : 'no_sale_found_external_sources_unchecked',
      excludedByReferenceRule:excludesReferenceRule(storage, internalId),
      _groupEligibleBase: Boolean(stored && status === 'ENABLED' && mappingValid && account.queryComplete === true && account.configurationComplete === true && latestMetricsValid && market && !snapshotTotals.error && snapshotTotals.impressions != null && snapshotTotals.clicks != null && snapshotTotals.impressionDays > 0 && snapshotTotals.clickDays > 0 && totals.impressions != null && totals.clicks != null && totals.impressionDays > 0 && totals.clickDays > 0),
      _saleFound: saleFound,
    };
  });

  const knownLatest = new Set(latestItems.keys());
  for (const stored of base.campanhas) {
    const id = String(stored?.id || ''), localStatus = String(stored?._status || stored?.status || '').toLowerCase();
    if (!id || knownLatest.has(id) || ['historico','histórico'].includes(localStatus)) continue;
    const name = String(stored?.nome_mcc || stored?.nome_exibicao || 'Campanha');
    const identity = productIdentity(stored, name, getProductName), market = campaignMarket(name);
    rows.push({
      groupKey:JSON.stringify([identity.key,market || `unknown:${id}`]),
      product:identity.label, market, campaignName:name,
      accountSuffix:String(stored?.conta_id || '').replace(/\D/g,'').slice(-4) || null,
      hubStatus:String(stored?._status || stored?.status || '') || null,
      snapshotOnly:stored?.apiSnapshotOnly === true,
      savedApiStatus:null, accountDate:null, captureCompletedAtUtc:latest?.completedAtUtc || null,
      effectiveStatus:null, statusOverrideApplied:false,
      mappingStatus:'not_present_in_latest_capture', googleCampaignId:null,
      queryComplete:null, configurationComplete:null, dailyImpressions:null, dailyClicks:null,
      consolidatedImpressions:null, consolidatedClicks:null, consolidatedObservedDays:{impressions:0,clicks:0}, metricSource:'Diário operacional consolidado; snapshots D0 retidos validados separadamente', snapshotD0Totals:{impressions:null,clicks:null,observedDays:{impressions:0,clicks:0}}, snapshotSeriesError:null,
      diaryComparison:{impressions:null,clicks:null,observedDays:{impressions:0,clicks:0}},
      saleFoundInLocalDiaryOrHubSales:false, localSaleCheck:'not_evaluated_without_current_capture',
      excludedByReferenceRule:excludesReferenceRule(storage,id),
      _groupEligibleBase:false, _saleFound:false, _mappingValid:false,
    });
  }

  const groups = new Map();
  for (const row of rows) {
    const group = groups.get(row.groupKey) || [];
    group.push(row); groups.set(row.groupKey, group);
  }
  for (const group of groups.values()) {
    const eligible = group.filter(row => row._groupEligibleBase);
    const invalidEnabled = group.some(row => row.effectiveStatus === 'ENABLED' && !row._groupEligibleBase);
    let reference = null, candidates = [];
    if (eligible.length >= 2 && !invalidEnabled) {
      reference = eligible.filter(row => row.consolidatedImpressions >= settings.referenceImpressions && row.consolidatedClicks >= settings.referenceClicks)
        .sort((a, b) => b.consolidatedImpressions - a.consolidatedImpressions || String(a.googleCampaignId).localeCompare(String(b.googleCampaignId), 'en', {numeric:true}))[0] || null;
      if (reference) candidates = eligible.filter(row => row.internalId !== reference.internalId && !row._saleFound && row.consolidatedImpressions >= settings.competitorMinImpressions)
        .sort((a, b) => Math.abs(a.consolidatedImpressions - reference.consolidatedImpressions) - Math.abs(b.consolidatedImpressions - reference.consolidatedImpressions) || a.consolidatedImpressions - b.consolidatedImpressions || String(a.googleCampaignId).localeCompare(String(b.googleCampaignId), 'en', {numeric:true}));
    }
    const selected = new Set(candidates.slice(0, settings.maxPausesPerProductPerSnapshot).map(row => row.internalId));
    for (const row of group) {
      row.referenceCampaign = reference?.campaignName || null;
      row.referenceImpressions = reference?.consolidatedImpressions ?? null;
      row.referenceClicks = reference?.consolidatedClicks ?? null;
      row.criteria = {
        minimumReferenceImpressions:settings.referenceImpressions,
        minimumReferenceClicks:settings.referenceClicks,
        minimumCompetitorImpressions:settings.competitorMinImpressions,
        maximumPausesPerProductPerCapture:settings.maxPausesPerProductPerSnapshot,
      };
      let reasonCode, reason, result;
      if (row.hubStatus === 'historico' || row.hubStatus === 'histórico') { result='excluded'; reasonCode='historical'; reason='A campanha está marcada como histórica no Hub.'; }
      else if (!row.effectiveStatus) { result='undetermined'; reasonCode='saved_status_missing'; reason=latest?'A campanha não apareceu na captura D0 mais recente; o status salvo não pode ser confirmado.':'Não há captura D0 retida para confirmar o status salvo.'; }
      else if (row.effectiveStatus !== 'ENABLED') { result='excluded'; reasonCode='status_not_enabled'; reason=`O status efetivo é ${row.effectiveStatus}${row.statusOverrideApplied?' por override manual mais recente':' na captura mais recente'}.`; }
      else if (!row.market) { result='undetermined'; reasonCode='market_unavailable'; reason='Os países no nome não puderam ser identificados com segurança; o grupo não é comparável.'; }
      else if (!row._mappingValid) { result='undetermined'; reasonCode='campaign_mapping_invalid'; reason='O vínculo com MCC/conta/campanha não está completo na captura.'; }
      else if (!row.queryComplete || !row.configurationComplete) { result='undetermined'; reasonCode='capture_incomplete'; reason='A consulta ou configuração da conta está incompleta na captura.'; }
      else if (row.snapshotSeriesError) { result='undetermined'; reasonCode='snapshot_series_invalid'; reason=row.snapshotSeriesError; }
      else if (!row._groupEligibleBase) { result='undetermined'; reasonCode='metrics_incomplete'; reason='Métricas consolidadas ou D0 estão ausentes/inválidas.'; }
      else if (group.length < 2 || eligible.length < 2) { result='excluded'; reasonCode='no_comparable_competitor'; reason='Não há pelo menos duas campanhas ENABLED, válidas e comparáveis neste produto/mercado.'; }
      else if (invalidEnabled) { result='undetermined'; reasonCode='group_blocked_by_incomplete_campaign'; reason='Outra campanha ENABLED do mesmo produto/mercado tem dados incompletos; a regra bloqueia o grupo.'; }
      else if (!reference) { result='excluded'; reasonCode='reference_minimums_not_met'; reason=`Nenhuma campanha do grupo atingiu simultaneamente ${settings.referenceImpressions} impressões e ${settings.referenceClicks} clique(s) consolidados para ser referência.`; }
      else if (row.internalId === reference.internalId) { result='reference'; reasonCode='selected_as_reference'; reason='Foi selecionada como referência por ter o maior total de impressões entre as campanhas que atingiram ambos os mínimos.'; }
      else if (row._saleFound) { result='protected'; reasonCode='sale_protected'; reason='Há venda/conversão registrada nas fontes locais verificadas; a campanha fica protegida.'; }
      else if (row.consolidatedImpressions < settings.competitorMinImpressions) { result='excluded'; reasonCode='below_competitor_minimum'; reason=`A campanha tem ${row.consolidatedImpressions} impressão(ões) consolidadas; o mínimo de concorrente é ${settings.competitorMinImpressions}.`; }
      else if (selected.has(row.internalId) && row.excludedByReferenceRule) { result='excluded'; reasonCode='campaign_rule_exception'; reason='A campanha atende à comparação, mas tem exceção ativa para esta regra.'; }
      else if (selected.has(row.internalId)) { result=settings.enabled?'eligible':'rule_disabled'; reasonCode=settings.enabled?'eligible_by_reference_metrics':'rule_disabled'; reason=settings.enabled?'É a concorrente mais próxima da referência por impressões dentro do limite desta captura.':'Atende aos critérios de comparação, mas a regra está desativada neste perfil.'; }
      else if (candidates.some(item=>item.internalId===row.internalId)) { result='excluded'; reasonCode='pause_limit_reached'; reason=`A concorrente atende aos critérios, mas o limite de ${settings.maxPausesPerProductPerSnapshot} pausa(s) por produto/captura foi preenchido por outra campanha mais próxima.`; }
      else { result='excluded'; reasonCode='not_selected_by_rule'; reason='Não foi selecionada como concorrente pausável após aplicar proteção de vendas e ordem de proximidade.'; }
      row.result=result; row.reasonCode=reasonCode; row.reason=reason;
      row.exceptionForReferenceRule=Boolean(row.excludedByReferenceRule);
      delete row.excludedByReferenceRule;
      delete row._groupEligibleBase; delete row._saleFound; delete row._mappingValid; delete row.internalId; delete row.groupKey;
    }
  }

  const filtered = rows.filter(row => !query || comparable(row.campaignName).includes(query) || comparable(row.product).includes(query));
  const summary = {campaignCount:filtered.length, eligible:0, selectedAsReference:0, protected:0, excluded:0, undetermined:0, ruleDisabled:0};
  for (const row of filtered) {
    if (row.result === 'eligible') summary.eligible++;
    else if (row.result === 'reference') summary.selectedAsReference++;
    else if (row.result === 'protected') summary.protected++;
    else if (row.result === 'undetermined') summary.undetermined++;
    else if (row.result === 'rule_disabled') summary.ruleDisabled++;
    else summary.excluded++;
  }
  return {
    format:'hub-auto-pause-reference-competitor-diagnostic-v1',
    generatedAt:new Date().toISOString(),
    source:'base local do Hub e snapshots D0 retidos; nenhuma consulta ao Google Ads',
    latestCaptureAtUtc:latest?.completedAtUtc || null,
    rule:{...settings,snapshotRetentionLimit:snapshotRetentionLimit(storage),snapshotsAnalyzed:snapshots.length},
    summary,
    pagination:{offset,limit,returnedCount:Math.min(limit,Math.max(0,filtered.length-offset)),nextOffset:offset+limit<filtered.length?offset+limit:null},
    campaigns:filtered.slice(offset,offset+limit),
    limitations:[
      'Esta consulta reavalia os dados locais atuais; não reconstrói uma avaliação antiga sem detalhes por campanha.',
      'A situação salva na captura não é uma leitura ao vivo do Google Ads.',
      'A regra valida a série D0 pelos snapshots retidos, mas escolhe referência e concorrente com os totais consolidados do Diário operacional, como o avaliador de produção. snapshotD0Totals permite comparar as fontes.',
      'A proteção de venda nesta consulta cobre conversões do Diário e vendas salvas na base local; fontes externas de venda podem não estar representadas. O preflight normal da pausa continua responsável pela checagem final.',
      'O resultado é um diagnóstico somente leitura; não solicita nem executa pausas.',
    ],
  };
}
