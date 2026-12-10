const SETTINGS_KEY = 'hub:google-ads:auto-pause-zero-impressions-settings:v1';
const ENABLED_KEY = 'hub:google-ads:auto-pause-zero-impressions:v1';

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00.000Z`);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}

function comparable(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');
}

function campaignStartDate(campaign, referenceDate) {
  const confirmed = String(campaign?.data_inicio_confirmada || '');
  if (validDate(confirmed)) return confirmed;
  const name = String(campaign?.nome_mcc || campaign?.nome_campanha_exato || '');
  const match = name.match(/^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?/);
  if (!match) return null;
  const year = match[3]
    ? (match[3].length === 2 ? `20${match[3]}` : match[3])
    : String(campaign?.data_inicio_ano_inferido || referenceDate.slice(0, 4));
  const date = `${year}-${match[2].padStart(2, '0')}-${match[1].padStart(2, '0')}`;
  return validDate(date) ? date : null;
}

function daysBetween(start, end) {
  return Math.floor((Date.parse(`${end}T00:00:00.000Z`) - Date.parse(`${start}T00:00:00.000Z`)) / 86400000);
}

function localRuleSettings(storage) {
  let days = 30;
  try {
    const saved = JSON.parse(storage?.getItem(SETTINGS_KEY) || 'null');
    const parsed = Number(saved?.days);
    if (Number.isSafeInteger(parsed) && parsed >= 1) days = parsed;
  } catch {}
  let enabled = false;
  try { enabled = storage?.getItem(ENABLED_KEY) === 'active'; } catch {}
  return { days, enabled };
}

export function diagnoseZeroImpressionPauseRule({base, actions, storage, referenceDate, campaignQuery = '', limit = 100, offset = 0} = {}) {
  if (!base || !Array.isArray(base.campanhas) || !Array.isArray(base.diario)) throw new Error('A base operacional local está indisponível.');
  if (!validDate(referenceDate)) throw new Error('A data de referência local está inválida.');
  if (!Number.isInteger(limit) || limit < 1 || limit > 100 || !Number.isInteger(offset) || offset < 0) throw new Error('Paginação inválida.');
  if (typeof campaignQuery !== 'string' || campaignQuery.length > 253) throw new Error('Filtro de campanha inválido.');

  const settings = localRuleSettings(storage), query = comparable(campaignQuery), impressionsByCampaign = new Map();
  for (const record of base.diario) {
    const id = String(record?.campanha_id || ''), date = String(record?.data || ''), raw = record?.celulas?.B?.value;
    if (!id || !validDate(date) || raw == null || raw === '') continue;
    const impressions = Number(raw);
    if (!Number.isFinite(impressions) || impressions < 0) continue;
    const days = impressionsByCampaign.get(id) || new Map();
    days.set(date, impressions);
    impressionsByCampaign.set(id, days);
  }

  const rows = base.campanhas.filter(campaign => {
    const name = String(campaign?.nome_mcc || campaign?.nome_campanha_exato || '');
    return !query || comparable(name).includes(query);
  }).map(campaign => {
    const id = String(campaign?.id || ''), name = String(campaign?.nome_mcc || campaign?.nome_campanha_exato || 'Campanha');
    const info = actions?.get?.(id) || null, apiStatus = String(info?.campaignStatus || '').toUpperCase() || null;
    const localStatus = String(campaign?._status || campaign?.status || '').toLowerCase() || null;
    const byDate = impressionsByCampaign.get(id), startDate = campaignStartDate(campaign, referenceDate);
    let consecutiveZeroDays = null;
    if (byDate?.has(referenceDate)) {
      consecutiveZeroDays = 0;
      const cursor = new Date(`${referenceDate}T00:00:00.000Z`);
      while (true) {
        const date = cursor.toISOString().slice(0, 10);
        if (startDate && date < startDate || !byDate.has(date) || byDate.get(date) !== 0) break;
        consecutiveZeroDays++;
        cursor.setUTCDate(cursor.getUTCDate() - 1);
      }
    }
    const linked = info?.mappingStatus === 'mapped'
      && /^\d{10}$/.test(String(info?.managerCustomerId || ''))
      && /^\d{10}$/.test(String(info?.customerId || ''))
      && /^[1-9]\d{0,19}$/.test(String(info?.campaignId || ''));
    let result, reasonCode, reason;
    if (campaign?._status === 'historico') {
      result = 'excluded'; reasonCode = 'historical'; reason = 'Campanha marcada como histórica no Hub.';
    } else if (!info || !apiStatus) {
      result = 'undetermined'; reasonCode = 'api_status_missing'; reason = 'Não há status de campanha em uma captura completa e vinculada.';
    } else if (apiStatus !== 'ENABLED') {
      result = 'excluded'; reasonCode = 'api_status_not_enabled'; reason = `O status salvo na captura é ${apiStatus}.`;
    } else if (consecutiveZeroDays === null) {
      result = 'undetermined'; reasonCode = 'continuous_history_missing'; reason = 'Não há impressão diária observada para a data de referência ou a sequência tem lacuna.';
    } else if (consecutiveZeroDays < settings.days) {
      result = 'excluded'; reasonCode = 'below_threshold'; reason = `Faltam ${settings.days - consecutiveZeroDays} dia(s) para o limite.`;
    } else if (!linked) {
      result = 'undetermined'; reasonCode = 'campaign_mapping_invalid'; reason = 'A captura não tem vínculo seguro com a campanha.';
    } else if (!settings.enabled) {
      result = 'threshold_met_rule_disabled'; reasonCode = 'rule_disabled'; reason = 'A campanha atende ao limite, mas a regra está desativada neste perfil.';
    } else {
      result = 'eligible'; reasonCode = 'eligible'; reason = 'Atende ao status, histórico e limite configurados.';
    }
    return {
      campaignName: name,
      accountSuffix: String(info?.customerId || campaign?.conta_id || '').replace(/\D/g, '').slice(-4) || null,
      localHubStatus: localStatus,
      snapshotOnly: campaign?.apiSnapshotOnly === true,
      savedApiStatus: apiStatus,
      statusObservedAt: String(info?.observedAt || '') || null,
      captureSavedAt: String(info?.captureCapturedAtUtc || '') || null,
      referenceDate,
      consecutiveZeroDays,
      thresholdDays: settings.days,
      ruleEnabled: settings.enabled,
      result,
      reasonCode,
      reason,
      historyStartDate: startDate,
      observedDiaryDays: byDate ? [...byDate.keys()].filter(date => date <= referenceDate).length : 0,
    };
  }).sort((a, b) => a.campaignName.localeCompare(b.campaignName, 'pt-BR', {numeric:true, sensitivity:'base'}));

  const counts = {eligible:0, thresholdMetRuleDisabled:0, excluded:0, undetermined:0};
  for (const row of rows) {
    if (row.result === 'eligible') counts.eligible++;
    else if (row.result === 'threshold_met_rule_disabled') counts.thresholdMetRuleDisabled++;
    else if (row.result === 'undetermined') counts.undetermined++;
    else counts.excluded++;
  }
  return {
    format: 'hub-auto-pause-zero-impressions-diagnostic-v1',
    generatedAt: new Date().toISOString(),
    source: 'base operacional local, captura completa de status salva e Diário; nenhuma consulta à API',
    referenceDate,
    rule: {enabled:settings.enabled, thresholdDays:settings.days},
    summary: {campaignCount:rows.length, ...counts},
    pagination: {offset, limit, returnedCount:Math.min(limit, Math.max(0, rows.length - offset)), nextOffset:offset + limit < rows.length ? offset + limit : null},
    campaigns: rows.slice(offset, offset + limit),
    limitations: [
      'O status informado é o salvo na última captura completa local, não uma leitura ao vivo do Google Ads.',
      'A elegibilidade é reavaliada sobre a base local atual e não reconstrói motivos ausentes de avaliações antigas.',
      'Histórico contínuo exige uma observação diária para cada dia, incluindo a data de referência.',
    ],
  };
}
