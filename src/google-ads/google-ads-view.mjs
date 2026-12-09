import {hubTestUrl} from '../tracking/presell-test-url.mjs?v=1';
import {hideRoutineD1Review, showCaptureHistoryRecord} from './google-ads-history-visibility.mjs?v=2';
import { fetchGoogleAdsCampaignTrackingCoverage, fetchGoogleAdsConfiguration, fetchGoogleAdsDailyReport, fetchGoogleAdsSaoPauloDayReport, fetchGoogleAdsReport } from './google-ads-service.mjs?v=17';
import { normalizeGoogleAdsDailyReport, normalizeGoogleAdsReport, validateGoogleAdsDailyDateRange, validateGoogleAdsDateRange } from './google-ads-domain.mjs?v=7';
import { GOOGLE_ADS_ACCOUNTS_DIRECTORY_UPDATED_EVENT, refreshGoogleAdsAccountsDirectory } from './google-ads-accounts-directory-service.mjs?v=3';
import { validateGoogleAdsSearchTermsDateRange } from './google-ads-search-terms-domain.mjs?v=4';
import { queryGoogleAdsSearchTerms } from './google-ads-search-terms-controller.mjs?v=7';
import { renderGoogleAdsSearchTermsResults } from './google-ads-search-terms-results.mjs?v=26';
import { normalizeGoogleAdsConfiguration, googleAdsQualification, googleAdsStrategy, googleAdsBudget, googleAdsStatusReason, googleAdsConfigurationIssues } from './google-ads-config-domain.mjs?v=2';
import { compareGoogleAdsDailyReports } from './google-ads-compare-domain.mjs?v=2';
import { buildGoogleAdsCaptureDiff } from './google-ads-capture-diff-domain.mjs?v=4';
import { captureHistoryChangeIndicatesPause, findGoogleAdsAutomaticPauseForChange, findGoogleAdsObservedPauseForChange, googleAdsObservedPauseIntervalForChange } from './google-ads-pause-history-match.mjs?v=2';
import { compareGoogleAdsD0Snapshots } from './google-ads-d0-compare-domain.mjs?v=2';
import { readTrackingHubToken } from '../tracking/tracking-token-storage.mjs?v=2';
import {policyReviewRows} from './google-ads-policy-review-domain.mjs?v=1';
import {policyAdKey,selectedPolicyAds,removePolicyAdsSequentially} from './policy-bulk-remove.mjs?v=1';
import { loadGoogleAdsAccountsCache } from './google-ads-accounts-cache.mjs?v=4';
import { readGoogleAdsCaptureSnapshotRetention, writeGoogleAdsCaptureSnapshotRetention, normalizeGoogleAdsCaptureSnapshotRetention } from './google-ads-capture-snapshot-retention.mjs?v=1';
import { readGoogleAdsD1ReviewEnabled, writeGoogleAdsD1ReviewEnabled } from './google-ads-auto-update.mjs?v=16';
import { syncGoogleAdsFinalUrlHostCache, readGoogleAdsFinalUrlHostCache } from './google-ads-final-url-host-cache.mjs?v=2';
import { historyFinalHostResult } from './google-ads-history-final-host.mjs?v=1';
import { observedClicksWithoutBaseline, observedClickIndicator, isConfirmedFirstCampaignClick } from './google-ads-history-observed-clicks.mjs?v=3';
import { historyClickCost } from './google-ads-history-click-cost.mjs?v=1';
import { googleAdsCampaignBatchFinalUrlIndex, googleAdsCentralFinalUrlIndex } from './google-ads-campaign-batch-final-urls.mjs?v=2';
import { mountGoogleAdsQuotaObservability } from './google-ads-quota-observability-view.mjs?v=6';
import { refreshHostingerSitesDirectory } from '../hostinger/hostinger-sites-directory-service.mjs?v=1';
import { createHistoryRenderScheduler } from './history-render-scheduler.mjs?v=1';

const mountedRoots = new WeakMap();
const GOOGLE_ADS_INITIAL_RENDER_ROWS = 20;
const GOOGLE_ADS_RENDER_PAGE_SIZE = 20;
const GOOGLE_ADS_SEARCH_TERMS_PAGE_SIZE = 50;
const GOOGLE_ADS_CAPTURE_HISTORY_DISPLAY_KEY = 'hub:google-ads:change-history-display-limit:v1';
const GOOGLE_ADS_CAPTURE_HISTORY_DISPLAY_DEFAULT = 10;
const GOOGLE_ADS_CAPTURE_HISTORY_DISPLAY_MAX = 40;
// Two accounts at a time; metrics and inventory for each account are fetched together.
const GOOGLE_ADS_D0_QUERY_CONCURRENCY = 2;
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);

function isoLocalDate(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function defaultDates(now = new Date()) {
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  end.setDate(end.getDate() - 1);
  const start = new Date(end);
  start.setDate(start.getDate() - 6);
  return { dateFrom: isoLocalDate(start), dateTo: isoLocalDate(end) };
}

function todayInTimeZone(timeZone) {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: timeZone || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
    return `${parts.find(part => part.type === 'year')?.value}-${parts.find(part => part.type === 'month')?.value}-${parts.find(part => part.type === 'day')?.value}`;
  } catch {
    return isoLocalDate(new Date());
  }
}

function strictTodayInTimeZone(timeZone) {
  const zone = String(timeZone || '').trim();
  if (!zone) throw new Error('O fuso horário desta conta não foi informado pelo Google Ads.');
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const date = `${parts.find(part => part.type === 'year')?.value}-${parts.find(part => part.type === 'month')?.value}-${parts.find(part => part.type === 'day')?.value}`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`Não foi possível determinar a data atual no fuso ${zone}.`);
  return date;
}

function managerKey(manager) {
  return manager.customerId ?? 'direct';
}

function money(micros, currencyCode) {
  if (micros == null) return '—';
  try {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: currencyCode || 'USD', maximumFractionDigits: 2 }).format(micros / 1_000_000);
  } catch {
    return `${(micros / 1_000_000).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} ${currencyCode || ''}`.trim();
  }
}

function moneyAmount(amount, currencyCode) {
  if (amount == null) return '—';
  try {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: currencyCode || 'USD', maximumFractionDigits: 2 }).format(amount);
  } catch {
    return `${amount.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} ${currencyCode || ''}`.trim();
  }
}

function clickBankSaleCommission(record) {
  if (record?.commissionTotal == null) return 'indisponível';
  const amount = Number(record.commissionTotal);
  if (!Number.isFinite(amount)) return 'indisponível';
  const currency = /^[A-Z]{3}$/.test(String(record.currencyCode || '')) ? record.currencyCode : null;
  return currency
    ? moneyAmount(amount, currency)
    : `${amount.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 })} (moeda indisponível)`;
}

function captureHistoryTimestamp(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return 'Horário indisponível';
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function captureHistoryBusinessDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return '';
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
    ? new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', dateStyle: 'short' }).format(date)
    : '';
}

function normalizeGoogleAdsCaptureHistoryDisplayLimit(value) {
  const number = Number(value);
  return Number.isInteger(number)
    ? Math.min(GOOGLE_ADS_CAPTURE_HISTORY_DISPLAY_MAX, Math.max(1, number))
    : GOOGLE_ADS_CAPTURE_HISTORY_DISPLAY_DEFAULT;
}

function readGoogleAdsCaptureHistoryDisplayLimit() {
  try {
    const value = localStorage.getItem(GOOGLE_ADS_CAPTURE_HISTORY_DISPLAY_KEY);
    return value == null ? GOOGLE_ADS_CAPTURE_HISTORY_DISPLAY_DEFAULT : normalizeGoogleAdsCaptureHistoryDisplayLimit(value);
  } catch {
    return GOOGLE_ADS_CAPTURE_HISTORY_DISPLAY_DEFAULT;
  }
}

function writeGoogleAdsCaptureHistoryDisplayLimit(value) {
  try {
    localStorage.setItem(GOOGLE_ADS_CAPTURE_HISTORY_DISPLAY_KEY, String(normalizeGoogleAdsCaptureHistoryDisplayLimit(value)));
    return true;
  } catch {
    return false;
  }
}

function integer(value) {
  return Number(value || 0).toLocaleString('pt-BR', { maximumFractionDigits: 0 });
}

function percentRatio(value) {
  return value == null ? '—' : new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 2 }).format(value);
}

function impressionShare(value) {
  if (value == null) return '—';
  if (value <= 0.0999) return '<10%*';
  return percentRatio(value);
}

function campaignStatus(value) {
  return ({ ENABLED: 'Ativa', PAUSED: 'Pausada', REMOVED: 'Removida', UNKNOWN: 'Desconhecida' })[value] || value || '—';
}

function channelType(value) {
  return ({ SEARCH: 'Pesquisa', DISPLAY: 'Display', SHOPPING: 'Shopping', VIDEO: 'Vídeo', PERFORMANCE_MAX: 'Performance Max', DEMAND_GEN: 'Demand Gen', MULTI_CHANNEL: 'Multicanal', LOCAL: 'Local', SMART: 'Smart' })[value] || value || '—';
}

function googleAdsCampaignDeliveryHistory(records) {
  return (Array.isArray(records) ? records : []).flatMap(record => {
    const snapshot = record?.operationSnapshot;
    if (snapshot?.type !== 'campaign_delivery_started') return [];
    const deliveryId = String(record.id || '').trim();
    const productName = String(record.productName || '').trim();
    const completedAtUtc = String(record.createdAt || '').trim();
    if (!deliveryId || !productName || !Number.isFinite(Date.parse(completedAtUtc))) return [];
    return [{
      id: `campaign-delivery:${deliveryId}`,
      eventType: 'campaign_delivery_started',
      completedAtUtc,
      deliveryId,
      productName,
      offerName: String(record.offerName || '').trim(),
      sourceActivity: String(snapshot.sourceActivity || '').trim() || 'Curadoria ClickBank',
      destinationActivity: String(snapshot.destinationActivity || '').trim() || 'Criação de campanha',
      countries: Array.isArray(record.countries) ? [...record.countries] : [],
    }];
  });
}

function mergeGoogleAdsCaptureHistory(captureHistory, deliveryRecords) {
  return [
    ...(Array.isArray(captureHistory) ? captureHistory : []),
    ...googleAdsCampaignDeliveryHistory(deliveryRecords),
  ];
}

export function mount({ root, onOpenSettings = () => {}, onOpenCampaignList = null, onOpenCampaignDiary = null, getComparisonSnapshot = () => null, getOverviewCampaignStatus = () => null, getApiCapturesSnapshot = () => [], getApiCaptureHistorySnapshot = () => [], getApiCaptureSnapshotsSnapshot = () => [], getCampaignDeliveryHistorySnapshot = () => [], getCampaignBatchSnapshot = () => ({ batches: [] }), onCaptureSnapshotRetentionChange = null, onPreviewDailyCaptures = null, onSaveDailyCaptures = null, getApiCaptureDateRange = null, getGoogleAdsAutoUpdateStatus = () => null, getGoogleAdsSourceMode = () => 'api', onGoogleAdsAutoUpdateToggle = () => {}, onGoogleAdsRunNow = async () => {}, onGoogleAdsAutoUpdateIntervalChange = () => {}, onGoogleAdsHttp502RetryIntervalChange = () => {}, getUnreadCaptureHistoryIds = () => [], onCaptureHistoryOpened = () => {}, onRecordObservedPause = async () => {} } = {}) {
  if (!root) throw new Error('A área da integração Google Ads não foi encontrada.');
  const existing = mountedRoots.get(root);
  if (existing) {
    existing.refreshCaptureHistory?.({ google_ads_api_change_history: getApiCaptureHistorySnapshot(), google_ads_api_capture_snapshots: getApiCaptureSnapshotsSnapshot(), google_ads_campaign_delivery_history: getCampaignDeliveryHistorySnapshot() });
    return existing;
  }

  const tokenState = readTrackingHubToken();
  const dates = defaultDates();
  const cachedDirectory = loadGoogleAdsAccountsCache();
  const state = {
    tokenReady: Boolean(tokenState.token),
    accounts: cachedDirectory?.accounts || null,
    report: null,
    dailyReport: null,
    dailyComparison: null,
    captureDiff: null,
    captureHistory: mergeGoogleAdsCaptureHistory(getApiCaptureHistorySnapshot(), getCampaignDeliveryHistorySnapshot()),
    captureSnapshots: Array.isArray(getApiCaptureSnapshotsSnapshot()) ? getApiCaptureSnapshotsSnapshot() : [],
    captureHistoryDisplayLimit: readGoogleAdsCaptureHistoryDisplayLimit(),
    captureHistoryPageLimits: new Map(),
    captureHistorySelectedId: null,
    captureSnapshotRetentionLimit: readGoogleAdsCaptureSnapshotRetention(),
    captureSnapshotRetentionDraft: String(readGoogleAdsCaptureSnapshotRetention()),
    captureSnapshotRetentionApplying: false,
    captureSnapshotRetentionMessage: '',
    d0Comparison: null,
    d0ComparisonPageLimit: GOOGLE_ADS_INITIAL_RENDER_ROWS,
    queryDiagnostics: null,
    queryDiagnosticsDismissed: false,
    pendingD0Capture: null,
    d0QueryMode: 'all',
    dailyMode: null,
    pendingClosure: null,
    closeoutDate: '',
    closeoutSavedAt: '',
    closeoutRunning: false,
    closeoutQueryMode: 'all',
    reportFailures: [],
    dailyFailures: [],
    searchTermsReports: null,
    searchTermsFailures: [],
    searchTermsPending: false,
    searchTermsProgress: '',
    searchTermsTotalAccounts: 0,
    searchTermsDateFrom: '',
    searchTermsDateTo: '',
    searchTermsVisibleCount: GOOGLE_ADS_SEARCH_TERMS_PAGE_SIZE,
    trackingAuditReports: null,
    trackingAuditFailures: [],
    trackingAuditPending: false,
    trackingAuditCompletedAt: '',
    trackingAuditMessage: '',
    reportPageLimits: new Map(),
    capturePreviewDetailsOpen: false,
    operationalDiffOpen: false,
    selectedManagerKey: '',
    selectedCustomerIds: new Set(),
    dateFrom: dates.dateFrom,
    dateTo: dates.dateTo,
    captureWindowDays: 1,
    accountsPending: false,
    reportPending: false,
    message: '',
    messageError: false,
  };

  root.innerHTML = `
    <div class="google-ads-view">
      <div class="google-ads-view-actions">
        <div id="googleAdsCaptureHistoryLimit"></div>
        <div class="google-ads-source-actions" role="group" aria-label="Ações da integração">
          <button id="googleAdsRunAutomaticUpdateNow" class="btn primary" type="button" aria-describedby="googleAdsRunAutomaticUpdateStatus">Executar atualização agora</button>
          <button id="googleAdsAutoUpdateSettings" class="btn" type="button">Abrir configurações</button>
          <span id="googleAdsRunAutomaticUpdateStatus" class="google-ads-run-now-status" role="status" aria-live="polite"></span>
        </div>
      </div>
      <section class="google-ads-card">
        <dialog id="googleAdsAutoUpdateDialog" class="google-ads-auto-update-dialog" aria-labelledby="googleAdsAutoUpdateDialogTitle">
          <div class="google-ads-auto-update-dialog-content">
            <div><div class="google-ads-eyebrow">PREFERÊNCIAS DESTE PERFIL</div><h2 id="googleAdsAutoUpdateDialogTitle">Configurações da integração Google Ads</h2></div>
            <label for="googleAdsAutoUpdateInterval">Intervalo da captura D0</label>
            <select id="googleAdsAutoUpdateInterval" class="input">
              <option value="30">A cada 30 minutos</option>
              <option value="40">A cada 40 minutos</option>
              <option value="50">A cada 50 minutos</option>
              <option value="60">A cada 1 hora (padrão)</option>
              <option value="70">A cada 1 hora e 10 minutos</option>
              <option value="80">A cada 1 hora e 20 minutos</option>
              <option value="90">A cada 1 hora e 30 minutos</option>
              <option value="100">A cada 1 hora e 40 minutos</option>
              <option value="110">A cada 1 hora e 50 minutos</option>
              <option value="120">A cada 2 horas</option>
              <option value="150">A cada 2 horas e 30 minutos</option>
              <option value="180">A cada 3 horas</option>
              <option value="240">A cada 4 horas</option>
              <option value="360">A cada 6 horas</option>
              <option value="720">A cada 12 horas</option>
              <option value="1440">A cada 24 horas</option>
            </select>
            <section class="google-ads-auto-update-controls google-ads-http-502-retry-settings" aria-labelledby="googleAdsHttp502RetryTitle">
              <div>
                <h3 id="googleAdsHttp502RetryTitle">Retentativa automática após HTTP 502</h3>
                <p>Define quando o Hub repetirá uma captura D0 automática após indisponibilidade HTTP 502. Outros erros, incluindo HTTP 429 de cota, mantêm a retentativa atual de 1 hora.</p>
                <p id="googleAdsHttp502RetryCurrent">Intervalo atual: 1 hora (60 minutos).</p>
              </div>
              <div class="google-ads-http-502-retry-form">
                <label for="googleAdsHttp502RetryInterval">Tentar novamente após (minutos)</label>
                <div class="google-ads-http-502-retry-actions">
                  <input id="googleAdsHttp502RetryInterval" class="input" type="number" min="5" max="1440" step="1" value="60" inputmode="numeric" aria-describedby="googleAdsHttp502RetryHelp">
                  <button id="googleAdsHttp502RetryApply" class="btn" type="button">Aplicar novo intervalo de tentativa automática</button>
                </div>
                <p id="googleAdsHttp502RetryHelp">Entre 5 minutos e 24 horas. Cada tentativa faz uma nova consulta e pode consumir cota.</p>
                <p id="googleAdsHttp502RetryMessage" class="google-ads-http-502-retry-message" role="status" aria-live="polite"></p>
              </div>
            </section>
            <section class="google-ads-auto-update-controls" aria-labelledby="googleAdsAutoUpdateToggleHeading">
              <div><h3 id="googleAdsAutoUpdateToggleHeading">Atualização automática</h3><p>Ative ou pause as capturas automáticas D0 e o fechamento D−1 neste perfil.</p></div>
              <button id="googleAdsAutoUpdateToggle" class="btn" type="button" aria-describedby="googleAdsAutoUpdateStatus googleAdsAutoUpdateDetails"><span id="googleAdsAutoUpdateToggleTitle">Ativar atualização automática</span><span id="googleAdsAutoUpdateNextExecution" hidden></span></button>
              <span id="googleAdsAutoUpdateStatus" class="google-ads-visually-hidden" aria-live="polite"></span>
              <span id="googleAdsAutoUpdateDetails" class="google-ads-visually-hidden"></span>
            </section>
            <section class="google-ads-auto-update-controls google-ads-d1-review-controls" aria-labelledby="googleAdsD1ReviewTitle">
              <div><h3 id="googleAdsD1ReviewTitle">Revisão automática de D−1</h3><p>Reconsulta as métricas do mesmo dia 24 horas após um fechamento completo; se falhar, tenta novamente a cada hora. É somente leitura, consome cota da Google Ads API e não altera campanhas.</p><p id="googleAdsD1ReviewStatus" role="status" aria-live="polite"></p></div>
              <button id="googleAdsD1ReviewToggle" class="btn" type="button" aria-pressed="true" aria-describedby="googleAdsD1ReviewStatus"><span id="googleAdsD1ReviewToggleTitle">Pausar revisão automática D−1</span></button>
            </section>
            <div id="googleAdsSnapshotRetentionArea"></div>
            <section class="google-ads-closeout google-ads-d0-closeout google-ads-d0-settings" aria-labelledby="googleAdsD0Title">
              <div><div class="google-ads-eyebrow">ACOMPANHAMENTO DO DIA</div><h3 id="googleAdsD0Title">Atualização de D0</h3><small>Ao consultar, esta janela fecha e a prévia aparece na página. Nada é gravado até você validar e clicar em Atualizar base.</small></div>
              <div class="google-ads-closeout-actions"><button id="googleAdsD0AllPreview" class="btn" type="button">Atualizar API Google manualmente · todas</button><button id="googleAdsD0ActivePreview" class="btn primary" type="button">Atualizar API Google manualmente · ativas</button></div>
            </section>
            <p id="googleAdsAutoUpdateSettingsMessage" class="google-ads-auto-update-dialog-message" role="status" aria-live="polite"></p>
            <div class="google-ads-auto-update-dialog-actions"><button id="googleAdsAutoUpdateSettingsCancel" class="btn" type="button">Cancelar</button><button id="googleAdsAutoUpdateSettingsSave" class="btn primary" type="button">Salvar intervalo</button></div>
          </div>
        </dialog>
        <section class="google-ads-closeout" aria-labelledby="googleAdsCloseoutTitle" hidden>
          <div><div class="google-ads-eyebrow">ATUALIZAÇÃO DIÁRIA</div><h3 id="googleAdsCloseoutTitle">Fechamento de D−1</h3><p id="googleAdsCloseoutDate"></p></div>
          <div class="google-ads-closeout-actions"><button id="googleAdsCloseoutPreview" class="btn" type="button">Ver diferenças · todas</button><button id="googleAdsCloseoutActivePreview" class="btn primary" type="button">Ver diferenças · ativas</button><button id="googleAdsCloseoutSave" class="btn" type="button" hidden>Atualizar base</button></div>
        </section>
        <section id="googleAdsQueryDiagnostics" class="google-ads-query-diagnostics" aria-live="polite" hidden></section>
        <section id="googleAdsD0ComparisonArea" class="google-ads-d0-comparison" aria-live="polite" hidden></section>
        <div id="googleAdsD0SaveActions" class="google-ads-d0-save-actions" role="group" aria-label="Confirmação da atualização D0" hidden>
          <p>Prévia pronta. Revise os dados e confirme para atualizar a base.</p>
          <button id="googleAdsD0Save" class="btn primary" type="button">Atualizar base</button>
        </div>
        <section id="googleAdsCaptureHistory" class="google-ads-capture-history" aria-label="Histórico de atividades e capturas"></section>
        <div id="googleAdsQuotaObservability"></div>
        <section class="google-ads-tracking-audit" aria-labelledby="googleAdsTrackingAuditTitle">
          <div class="google-ads-tracking-audit-heading"><div><h3 id="googleAdsTrackingAuditTitle">Cobertura do rastreamento de vendas por campanha</h3><p>Consulta somente de leitura às contas selecionadas e consome cota da API. Procura <code>utm_campaign={campaignid}</code> nas rotas ativas; não confirma chegada ao Track nem venda.</p></div><button id="googleAdsTrackingAuditRun" class="btn primary" type="button">Consultar cobertura</button></div>
          <p class="google-ads-tracking-audit-note">O resultado verifica a configuração de URL no Google Ads; não comprova que um clique chegou ao Track nem que uma venda foi recebida. Canais com URLs dinâmicas ou grupos de recursos podem ficar inconclusivos.</p>
          <div id="googleAdsTrackingAuditResults" class="google-ads-tracking-audit-results" role="status" aria-live="polite">Selecione uma ou mais contas no seletor abaixo e consulte a cobertura.</div>
        </section>
        <details class="google-ads-advanced-tools">
          <summary>Consultas, filtros e capturas manuais</summary>
          <div class="google-ads-advanced-tools-body">
        <div class="google-ads-toolbar">
          <button id="googleAdsRunReport" class="btn primary" type="button">Consultar desempenho</button>
          <button id="googleAdsRunDailyReport" class="btn" type="button">Prévia diária para comparar</button>
          <button id="googleAdsRunSearchTerms" class="btn" type="button">Consultar termos de pesquisa</button>
          <label class="google-ads-capture-window">Período para prévia/captura<select id="googleAdsCaptureWindow" class="input"><option value="1" selected>Hoje</option><option value="yesterday">Ontem</option><option value="2">Últimos 2 dias</option><option value="7">Últimos 7 dias</option></select></label>
          <button id="googleAdsPreviewNormalized" class="btn" type="button">Prévia normalizada · Hoje</button>
          <button id="googleAdsFeedToday" class="btn" type="button">Alimentar API · Hoje</button>
          <button id="googleAdsFeedAllAccounts" class="btn primary" type="button">Alimentar todas as contas · Hoje</button>
          <button id="googleAdsLast7Days" class="btn" type="button">Últimos 7 dias fechados</button>
          <button id="googleAdsOpenSettings" class="btn" type="button">Configurações globais</button>
        </div>
        <div id="googleAdsMessage" class="google-ads-message" role="status" aria-live="polite"></div>
        <div class="google-ads-controls">
          <label>MCC<select id="googleAdsManager" class="input" disabled><option value="">Atualize a lista de contas</option></select></label>
          <div class="google-ads-account-field"><span>Contas Google Ads</span><details id="googleAdsAccountPicker" class="google-ads-account-picker" aria-disabled="true">
            <summary id="googleAdsAccountSummary">Atualize a lista de contas</summary>
            <div class="google-ads-account-menu"><div class="google-ads-account-actions"><button id="googleAdsSelectAllAccounts" class="btn" type="button">Selecionar todas</button><button id="googleAdsClearAccounts" class="btn" type="button">Limpar</button></div><div id="googleAdsAccountOptions" class="google-ads-account-options" role="group" aria-label="Contas Google Ads"></div></div>
          </details></div>
          <label>De · data da conta<input id="googleAdsDateFrom" class="input" type="date" value="${dates.dateFrom}"></label>
          <label>Até · data da conta<input id="googleAdsDateTo" class="input" type="date" value="${dates.dateTo}"></label>
        </div>
        <p class="google-ads-daily-note">A prévia normalizada e a alimentação de “Ontem” consultam o dia civil completo de São Paulo (00:00–23:59), agregando horas no fuso da conta. A captura alimenta D−1 no modo API. A prévia mostra status, qualificação e orçamento atuais apenas como referência; ao gravar D−1, só entra uma configuração anteriormente registrada naquela data. Hoje, 2 e 7 dias usam o fuso de cada conta; 2 e 7 dias incluem hoje e podem reconsultar dias anteriores para incorporar correções do Google. A API começa em 26/10/2026; a prévia não grava e o Diário MCC persistido não é regravado.</p>
          </div>
        </details>
        <div id="googleAdsReportArea" class="google-ads-report-area">
          <div class="google-ads-empty">Use “Atualizar API Google manualmente · todas” ou “Atualizar API Google manualmente · ativas” para consultar o D0. A captura só é salva após revisão e confirmação.</div>
        </div>
        <section id="googleAdsSearchTermsArea" class="google-ads-search-terms-area" aria-live="polite" hidden></section>
      </section>
    </div>`;

  const $ = selector => root.querySelector(selector);
  const managerSelect = $('#googleAdsManager');
  const accountPicker = $('#googleAdsAccountPicker');
  const accountSummary = $('#googleAdsAccountSummary');
  const accountOptions = $('#googleAdsAccountOptions');
  const selectAllAccountsButton = $('#googleAdsSelectAllAccounts');
  const clearAccountsButton = $('#googleAdsClearAccounts');
  const message = $('#googleAdsMessage');
  const reportArea = $('#googleAdsReportArea');
  const feedAllAccountsButton = $('#googleAdsFeedAllAccounts');
  const trackingAuditButton = $('#googleAdsTrackingAuditRun');
  const trackingAuditResults = $('#googleAdsTrackingAuditResults');
  const reportButton = $('#googleAdsRunReport');
  const dailyReportButton = $('#googleAdsRunDailyReport');
  const searchTermsButton = $('#googleAdsRunSearchTerms');
  const searchTermsArea = $('#googleAdsSearchTermsArea');
  const normalizedPreviewButton = $('#googleAdsPreviewNormalized');
  const feedTodayButton = $('#googleAdsFeedToday');
  const last7DaysButton = $('#googleAdsLast7Days');
  const settingsButton = $('#googleAdsOpenSettings');
  const autoUpdateButton = $('#googleAdsAutoUpdateToggle');
  const autoUpdateButtonTitle = $('#googleAdsAutoUpdateToggleTitle');
  const autoUpdateNextExecution = $('#googleAdsAutoUpdateNextExecution');
  const d1ReviewButton = $('#googleAdsD1ReviewToggle');
  const d1ReviewButtonTitle = $('#googleAdsD1ReviewToggleTitle');
  const d1ReviewStatus = $('#googleAdsD1ReviewStatus');
  const autoUpdateSettingsButton = $('#googleAdsAutoUpdateSettings');
  const runAutomaticUpdateNowButton = $('#googleAdsRunAutomaticUpdateNow');
  const runAutomaticUpdateNowStatus = $('#googleAdsRunAutomaticUpdateStatus');
  let runAutomaticUpdateNowPending = false;
  const autoUpdateDialog = $('#googleAdsAutoUpdateDialog');
  const autoUpdateIntervalSelect = $('#googleAdsAutoUpdateInterval');
  const http502RetryIntervalInput = $('#googleAdsHttp502RetryInterval');
  const http502RetryCurrent = $('#googleAdsHttp502RetryCurrent');
  const http502RetryApply = $('#googleAdsHttp502RetryApply');
  const http502RetryMessage = $('#googleAdsHttp502RetryMessage');
  const autoUpdateSettingsMessage = $('#googleAdsAutoUpdateSettingsMessage');
  const autoUpdateSettingsCancel = $('#googleAdsAutoUpdateSettingsCancel');
  const autoUpdateSettingsSave = $('#googleAdsAutoUpdateSettingsSave');
  const autoUpdateStatus = $('#googleAdsAutoUpdateStatus');
  const autoUpdateDetails = $('#googleAdsAutoUpdateDetails');
  const closeoutPreviewButton = $('#googleAdsCloseoutPreview');
  const closeoutActivePreviewButton = $('#googleAdsCloseoutActivePreview');
  const closeoutSaveButton = $('#googleAdsCloseoutSave');
  const d0AllPreviewButton = $('#googleAdsD0AllPreview');
  const d0ActivePreviewButton = $('#googleAdsD0ActivePreview');
  const d0SaveActionsArea = $('#googleAdsD0SaveActions');
  const d0SaveButton = $('#googleAdsD0Save');
  const d0ComparisonArea = $('#googleAdsD0ComparisonArea');
  mountGoogleAdsQuotaObservability({ root: $('#googleAdsQuotaObservability') });
  const captureHistoryArea = $('#googleAdsCaptureHistory');
  let centralFinalUrls = new Map();
  let historyFinalHostCache = null, historyFinalHostRead = null;
  function refreshHistoryFinalHosts(){
    if(historyFinalHostRead)return historyFinalHostRead;
    historyFinalHostRead=readGoogleAdsFinalUrlHostCache().then(cache=>{historyFinalHostCache=cache;if(root.isConnected&&state.captureHistorySelectedId)renderCaptureHistory()}).catch(()=>{historyFinalHostCache=null}).finally(()=>{historyFinalHostRead=null});
    return historyFinalHostRead;
  }
  void refreshHistoryFinalHosts();
  void googleAdsCentralFinalUrlIndex().then(index => { centralFinalUrls = index; renderCaptureHistory(); }).catch(() => {});
  const captureSnapshotRetentionArea = $('#googleAdsSnapshotRetentionArea');
  const queryDiagnosticsArea = $('#googleAdsQueryDiagnostics');
  const closeoutDateLabel = $('#googleAdsCloseoutDate');

  function autoUpdateTime(value) {
    const date = new Date(value || '');
    return Number.isFinite(date.getTime())
      ? new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(date)
      : '—';
  }

  function autoUpdateBusinessDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return '';
    const date = new Date(`${value}T12:00:00Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
      ? new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', day: '2-digit', month: '2-digit', year: 'numeric' }).format(date)
      : '';
  }

  function autoUpdateRetryIntervalLabel(value) {
    const minutes = Math.max(5, Math.trunc(Number(value) || 60));
    const human = minutes % 60 === 0 ? `${minutes / 60} ${minutes === 60 ? 'hora' : 'horas'}` : `${minutes} minutos`;
    return `${human} (${minutes} min)`;
  }

  function renderAutoUpdateStatus() {
    const snapshot = getGoogleAdsAutoUpdateStatus() || {};
    const enabled = snapshot.enabled === true;
    const running = snapshot.state === 'running';
    runAutomaticUpdateNowButton.disabled = runAutomaticUpdateNowPending || running || snapshot.supported === false;
    const d1ReviewEnabled = readGoogleAdsD1ReviewEnabled();
    autoUpdateButtonTitle.textContent = enabled ? 'Desativar atualização automática' : 'Ativar atualização automática';
    autoUpdateButton.setAttribute('aria-pressed', String(enabled));
    autoUpdateButton.disabled = snapshot.supported === false && !enabled;
    d1ReviewButtonTitle.textContent = d1ReviewEnabled ? 'Pausar revisão automática D−1' : 'Ativar revisão automática D−1';
    d1ReviewButton.setAttribute('aria-pressed', String(d1ReviewEnabled));
    const reviewDate = autoUpdateBusinessDate(snapshot.d1ReconciliationPendingDate) || snapshot.d1ReconciliationPendingDate || '';
    if (snapshot.d1ReconciliationRunning) {
      d1ReviewStatus.textContent = `Em execução · dados de ${autoUpdateBusinessDate(snapshot.pendingD1Date) || snapshot.pendingD1Date || 'data não informada'}.`;
    } else if (snapshot.d1ReconciliationBlocked) {
      d1ReviewStatus.textContent = `Há uma revisão pendente fora da janela automática · ${snapshot.d1ReconciliationBlockedDate || 'data não informada'}.`;
    } else if (!d1ReviewEnabled) {
      d1ReviewStatus.textContent = reviewDate ? `Pausada · a revisão de ${reviewDate} permanece na fila.` : 'Pausada · nenhuma revisão está aguardando. Fechamentos futuros ficarão pendentes para revisão.';
    } else if (reviewDate && (!enabled || snapshot.state === 'paused')) {
      d1ReviewStatus.textContent = `Ativada, mas aguardando a atualização automática e a fonte Google Ads API · revisão de ${reviewDate}.`;
    } else if (reviewDate) {
      d1ReviewStatus.textContent = `Ativada · próxima revisão de ${reviewDate} prevista para ${autoUpdateTime(snapshot.d1ReconciliationNextAtUtc)}.`;
    } else if (!enabled || snapshot.state === 'paused') {
      d1ReviewStatus.textContent = 'Ativada, mas aguardando a atualização automática, a fonte Google Ads API e o Hub aberto.';
    } else {
      d1ReviewStatus.textContent = 'Ativada · será agendada 24 horas após o próximo fechamento completo de D−1.';
    }
    let nextExecutionText = '';
    if (enabled && snapshot.state === 'running') {
      const operation = snapshot.d1ReconciliationRunning ? 'Revisão D−1' : snapshot.operation === 'D-1' ? 'D−1' : snapshot.operation || 'Captura';
      const businessDate = operation === 'D−1' ? autoUpdateBusinessDate(snapshot.pendingD1Date) : '';
      const reconciliationDate = snapshot.d1ReconciliationRunning ? autoUpdateBusinessDate(snapshot.pendingD1Date) : '';
      nextExecutionText = `${operation} em andamento${businessDate ? ` · dados de ${businessDate}` : reconciliationDate ? ` · dados de ${reconciliationDate}` : ''}`;
    } else if (enabled && snapshot.state === 'unsupported') {
      nextExecutionText = 'Indisponível neste navegador';
    } else if (enabled && snapshot.state === 'paused') {
      nextExecutionText = 'Pausada no modo Manifesto MCC';
    } else if (enabled && snapshot.d1BackfillBlocked) {
      nextExecutionText = `D−1 pendente desde ${autoUpdateBusinessDate(snapshot.pendingD1Date) || snapshot.pendingD1Date} · fora da janela de 14 dias`;
    } else if (enabled && snapshot.pendingD1Date) {
      const pendingDate = autoUpdateBusinessDate(snapshot.pendingD1Date) || snapshot.pendingD1Date;
      const pendingCount = Math.max(1, Number(snapshot.pendingD1Count) || 1);
      nextExecutionText = `D−1 pendente desde ${pendingDate} · ${pendingCount} dia(s)${snapshot.nextD1AttemptAtUtc ? ` · próxima: ${autoUpdateTime(snapshot.nextD1AttemptAtUtc)}` : ''}`;
    } else if (enabled && snapshot.d1ReconciliationBlocked) {
      nextExecutionText = `Revisão D−1 pendente desde ${snapshot.d1ReconciliationBlockedDate || 'data indisponível'} · fora da janela de 14 dias`;
    } else if (enabled && !d1ReviewEnabled && snapshot.d1ReconciliationPendingDate) {
      const reconciliationDate = autoUpdateBusinessDate(snapshot.d1ReconciliationPendingDate) || snapshot.d1ReconciliationPendingDate;
      nextExecutionText = `Revisão D−1 pausada · dados de ${reconciliationDate} continuam pendentes`;
    } else if (enabled && snapshot.d1ReconciliationPendingDate) {
      const reconciliationDate = autoUpdateBusinessDate(snapshot.d1ReconciliationPendingDate) || snapshot.d1ReconciliationPendingDate;
      nextExecutionText = `Revisão D−1 de ${reconciliationDate} · prevista: ${autoUpdateTime(snapshot.d1ReconciliationNextAtUtc)}`;
    } else if (enabled && snapshot.nextD0AttemptAtUtc) {
      nextExecutionText = `Próxima D0: ${autoUpdateTime(snapshot.nextD0AttemptAtUtc)}`;
    } else if (enabled) {
      nextExecutionText = 'Próxima D0: aguardando agendamento';
    }
    autoUpdateNextExecution.textContent = nextExecutionText;
    autoUpdateNextExecution.hidden = !nextExecutionText;
    const duration = snapshot.startedAtUtc && snapshot.state === 'running'
      ? ` · ${Math.max(0, Math.round((Date.now() - Date.parse(snapshot.startedAtUtc)) / 1000))} s`
      : '';
    if (snapshot.state === 'running') autoUpdateStatus.textContent = `${snapshot.d1ReconciliationRunning ? 'Revisão D−1' : snapshot.operation || 'Captura'} · ${snapshot.phase || 'em andamento'}${snapshot.operation === 'D-1' && snapshot.pendingD1Date ? ` · dados de ${autoUpdateBusinessDate(snapshot.pendingD1Date) || snapshot.pendingD1Date}` : ''}${duration}`;
    else if (snapshot.state === 'paused') autoUpdateStatus.textContent = 'Pausada';
    else if (snapshot.state === 'unsupported') autoUpdateStatus.textContent = 'Indisponível neste navegador';
    else if (snapshot.d1BackfillBlocked) autoUpdateStatus.textContent = `Fechamento D−1 pendente fora da janela de 14 dias · ${snapshot.pendingD1Date || ''}`;
    else if (snapshot.state === 'failed' || snapshot.state === 'blocked') autoUpdateStatus.textContent = `Aguardando correção · ${String(snapshot.lastError || snapshot.phase || 'falha na última tentativa').slice(0, 220)}`;
    else autoUpdateStatus.textContent = enabled ? 'Ativa neste perfil · nenhuma consulta em andamento' : 'Desativada neste perfil';
    const d0 = snapshot.lastD0;
    const d1 = snapshot.lastD1;
    const d0Text = d0 ? `D0 ${autoUpdateTime(d0.completedAtUtc)} · ${integer(d0.diffRowCount || 0)} diferença(s)` : 'D0 ainda sem captura automática';
    const d1Text = d1 ? `D−1 ${d1.date || '—'} · ${autoUpdateTime(d1.completedAtUtc)} · ${integer(d1.diffRowCount || 0)} diferença(s)` : 'D−1 ainda sem fechamento automático';
    const nextText = snapshot.nextD0AttemptAtUtc && enabled ? ` · Próxima D0: ${autoUpdateTime(snapshot.nextD0AttemptAtUtc)}` : '';
    const intervalMinutes = Number(snapshot.intervalMinutes) || 60;
    const intervalLabel = intervalMinutes % 60 === 0 ? `${intervalMinutes / 60} h` : intervalMinutes < 60 ? `${intervalMinutes} min` : `${Math.floor(intervalMinutes / 60)} h ${intervalMinutes % 60} min`;
    const backfillText = snapshot.d1BackfillBlocked
      ? ` · D−1 pendente desde ${snapshot.pendingD1Date || 'data indisponível'}; a rotina não marcou esse dia como concluído`
      : snapshot.pendingD1Date ? ` · Recuperação D−1 a partir de ${snapshot.pendingD1Date} (${Number(snapshot.pendingD1Count) || 1} dia(s) pendentes)` : '';
    const reconciliationQueue = Array.isArray(snapshot.d1ReconciliationQueue) ? snapshot.d1ReconciliationQueue : [];
    const reconciliationText = snapshot.d1ReconciliationBlocked
      ? ` · Revisão D−1 pendente fora da janela desde ${snapshot.d1ReconciliationBlockedDate || 'data indisponível'}`
      : snapshot.d1ReconciliationPendingDate ? ` · Revisão D−1 de ${snapshot.d1ReconciliationPendingDate} prevista para ${autoUpdateTime(snapshot.d1ReconciliationNextAtUtc)}`
        : snapshot.lastD1Reconciliation ? ` · Última revisão D−1 dos dados de ${snapshot.lastD1Reconciliation.date || 'data indisponível'} às ${autoUpdateTime(snapshot.lastD1Reconciliation.completedAtUtc)}` : '';
    autoUpdateDetails.textContent = `D0 a cada ${intervalLabel} · ${d0Text} · ${d1Text}${backfillText}${reconciliationText}${reconciliationQueue.length > 1 ? ` (${reconciliationQueue.length} revisões pendentes)` : ''}${nextText}${snapshot.lastError && snapshot.state !== 'failed' && snapshot.state !== 'blocked' ? ` · ${snapshot.lastError}` : ''}`;
    if (runAutomaticUpdateNowPending && running) {
      const operation = snapshot.d1ReconciliationRunning ? 'Revisão D−1' : snapshot.operation === 'D-1' ? 'Fechamento D−1' : 'Captura D0';
      runAutomaticUpdateNowStatus.textContent = `${operation} · ${snapshot.phase || 'em andamento'}`;
    }
  }

  runAutomaticUpdateNowButton.addEventListener('click', async () => {
    if (runAutomaticUpdateNowPending) return;
    runAutomaticUpdateNowPending = true;
    runAutomaticUpdateNowButton.disabled = true;
    runAutomaticUpdateNowStatus.classList?.remove?.('is-error');
    runAutomaticUpdateNowStatus.textContent = 'Iniciando atualização…';
    try {
      const result = await onGoogleAdsRunNow();
      if (result?.busy) {
        runAutomaticUpdateNowStatus.textContent = 'Já existe uma atualização em andamento neste perfil; aguarde a conclusão.';
      } else if (result?.failures?.length) {
        runAutomaticUpdateNowStatus.textContent = `Atualização parcial · ${result.savedCount} etapa(s) gravada(s). ${result.failures.join(' · ')}`;
        runAutomaticUpdateNowStatus.classList?.add?.('is-error');
      } else {
        runAutomaticUpdateNowStatus.textContent = `Atualização concluída · ${result?.savedCount || 0} etapa(s) gravada(s).`;
      }
    } catch (error) {
      runAutomaticUpdateNowStatus.textContent = error.message || 'Não foi possível executar a atualização agora.';
      runAutomaticUpdateNowStatus.classList?.add?.('is-error');
    } finally {
      runAutomaticUpdateNowPending = false;
      renderAutoUpdateStatus();
    }
  });

  autoUpdateSettingsButton.addEventListener('click', () => {
    const snapshot = getGoogleAdsAutoUpdateStatus() || {};
    autoUpdateIntervalSelect.value = String(Number(snapshot.intervalMinutes) || 60);
    const retryMinutes = Number(snapshot.http502RetryIntervalMinutes) || 60;
    http502RetryIntervalInput.value = String(retryMinutes);
    http502RetryCurrent.textContent = `Intervalo atual: ${autoUpdateRetryIntervalLabel(retryMinutes)}.`;
    autoUpdateSettingsMessage.textContent = '';
    http502RetryMessage.textContent = '';
    http502RetryMessage.classList.remove('is-error');
    autoUpdateDialog.showModal();
  });
  d1ReviewButton.addEventListener('click', () => {
    autoUpdateSettingsMessage.textContent = '';
    try {
      writeGoogleAdsD1ReviewEnabled(!readGoogleAdsD1ReviewEnabled());
      renderAutoUpdateStatus();
    } catch (error) {
      autoUpdateSettingsMessage.textContent = error.message || 'Não foi possível alterar a revisão automática D−1.';
    }
  });
  autoUpdateSettingsCancel.addEventListener('click', () => autoUpdateDialog.close());
  autoUpdateSettingsSave.addEventListener('click', async () => {
    autoUpdateSettingsSave.disabled = true;
    autoUpdateSettingsMessage.textContent = '';
    try {
      await onGoogleAdsAutoUpdateIntervalChange(Number(autoUpdateIntervalSelect.value));
      renderAutoUpdateStatus();
      autoUpdateDialog.close();
    } catch (error) {
      autoUpdateSettingsMessage.textContent = error.message || 'Não foi possível salvar o intervalo.';
    } finally {
      autoUpdateSettingsSave.disabled = false;
    }
  });
  http502RetryApply.addEventListener('click', async () => {
    const intervalMinutes = Number(http502RetryIntervalInput.value);
    http502RetryApply.disabled = true;
    http502RetryMessage.textContent = '';
    http502RetryMessage.classList.remove('is-error');
    try {
      if (!Number.isInteger(intervalMinutes) || intervalMinutes < 5 || intervalMinutes > 1440) {
        throw new Error('Informe um número inteiro entre 5 e 1440 minutos.');
      }
      await onGoogleAdsHttp502RetryIntervalChange(intervalMinutes);
      http502RetryCurrent.textContent = `Intervalo atual: ${autoUpdateRetryIntervalLabel(intervalMinutes)}.`;
      http502RetryMessage.textContent = `Aplicado às próximas falhas D0 por HTTP 502: nova tentativa após ${autoUpdateRetryIntervalLabel(intervalMinutes)}. Uma tentativa já agendada mantém o horário atual.`;
    } catch (error) {
      http502RetryMessage.textContent = error.message || 'Não foi possível salvar o intervalo de retentativa.';
      http502RetryMessage.classList.add('is-error');
    } finally {
      http502RetryApply.disabled = false;
    }
  });

  autoUpdateButton.addEventListener('click', async () => {
    autoUpdateButton.disabled = true;
    try {
      await onGoogleAdsAutoUpdateToggle(!(getGoogleAdsAutoUpdateStatus()?.enabled === true));
      renderAutoUpdateStatus();
    } catch (error) {
      setMessage(error.message || 'Não foi possível alterar a atualização automática.', true);
    } finally {
      renderAutoUpdateStatus();
    }
  });
  document.addEventListener('google-ads-auto-update-status', event => {
    if (!root.isConnected) return;
    renderAutoUpdateStatus(event.detail);
  });
  const dateFromInput = $('#googleAdsDateFrom');
  const dateToInput = $('#googleAdsDateTo');
  const captureWindowSelect = $('#googleAdsCaptureWindow');
  let queryDiagnosticsTimer = null;

  function formatQueryDuration(milliseconds) {
    if (!Number.isFinite(milliseconds) || milliseconds < 0) return '—';
    if (milliseconds < 1000) return `${Math.round(milliseconds)} ms`;
    const seconds = milliseconds / 1000;
    if (seconds < 60) return `${seconds.toFixed(1)} s`;
    const minutes = Math.floor(seconds / 60);
    return `${minutes} min ${Math.round(seconds % 60)} s`;
  }

  function updateQueryDiagnosticsClock() {
    const diagnostics = state.queryDiagnostics;
    if (!diagnostics) return;
    const now = performance.now();
    const totalElapsed = (diagnostics.finishedAt ?? now) - diagnostics.startedAt;
    const stepElapsed = diagnostics.currentStageStartedAt == null ? null : now - diagnostics.currentStageStartedAt;
    const totalElement = queryDiagnosticsArea.querySelector('[data-query-diagnostics-total]');
    const stepElement = queryDiagnosticsArea.querySelector('[data-query-diagnostics-step-time]');
    if (totalElement) totalElement.textContent = formatQueryDuration(totalElapsed);
    if (stepElement) stepElement.textContent = stepElapsed == null ? '—' : formatQueryDuration(stepElapsed);
    for (const timingElement of queryDiagnosticsArea.querySelectorAll('[data-query-diagnostics-account-timing]')) {
      const account = diagnostics.accounts[Number(timingElement.dataset.queryDiagnosticsAccountTiming)];
      if (!account) continue;
      const apiTime = account.apiMs == null
        ? account.status === 'running' && account.phase === 'API' && account.apiStartedAt != null ? formatQueryDuration(now - account.apiStartedAt) : '—'
        : formatQueryDuration(account.apiMs);
      const validationTime = account.validationMs == null
        ? account.status === 'running' && account.phase === 'Validação' && account.validationStartedAt != null ? formatQueryDuration(now - account.validationStartedAt) : '—'
        : formatQueryDuration(account.validationMs);
      const accountTotal = account.totalMs == null && account.startedAt != null
        ? formatQueryDuration(now - account.startedAt)
        : formatQueryDuration(account.totalMs);
      timingElement.textContent = `API ${apiTime} · validação ${validationTime} · total ${accountTotal}`;
    }
  }

  function renderQueryDiagnostics() {
    const diagnostics = state.queryDiagnostics;
    if (!diagnostics) {
      queryDiagnosticsArea.hidden = true;
      queryDiagnosticsArea.innerHTML = '';
      return;
    }
    if (state.queryDiagnosticsDismissed) {
      queryDiagnosticsArea.hidden = true;
      return;
    }
    queryDiagnosticsArea.hidden = false;
    const statusLabels = { running: 'Em andamento', complete: 'Concluída', partial: 'Parcial', failed: 'Falhou' };
    const accountStatusLabels = { queued: 'Na fila', running: 'Consultando', complete: 'Concluída', failed: 'Falhou' };
    const stages = diagnostics.stages.length
      ? diagnostics.stages.map(stage => `<li><span>${escapeHtml(stage.label)}</span><strong>${formatQueryDuration(stage.elapsedMs)}</strong>${stage.samples > 1 ? `<small>${stage.samples} medições · tempo acumulado</small>` : `<small>${escapeHtml(stage.statusLabel || 'Concluída')}</small>`}</li>`).join('')
      : '<li><span>Etapas ainda não concluídas</span><strong>—</strong></li>';
    const accounts = diagnostics.accounts.map((account, index) => `<li class="google-ads-diagnostic-account ${escapeHtml(account.status)}"><div><strong>${escapeHtml(account.name)}</strong><small>${escapeHtml(accountStatusLabels[account.status] || account.status)}${account.phase ? ` · ${escapeHtml(account.phase)}` : ''}</small></div><span data-query-diagnostics-account-timing="${index}">API — · validação — · total —</span>${account.error ? `<small class="google-ads-diagnostic-error">${escapeHtml(account.error)}</small>` : ''}</li>`).join('');
    const currentStageLabel = diagnostics.currentStage || (diagnostics.status === 'complete' ? 'Consulta concluída' : diagnostics.status === 'failed' ? 'Consulta interrompida' : 'Aguardando etapa');
    const currentStageProgress = diagnostics.progressLabel ? ` · ${diagnostics.progressLabel}` : '';
    const statusSpinner = diagnostics.status === 'running' ? '<span class="google-ads-diagnostic-spinner" aria-hidden="true"></span>' : '';
    queryDiagnosticsArea.innerHTML = `<div class="google-ads-query-diagnostics-inner"><div class="google-ads-query-diagnostics-head"><strong>Diagnóstico da última consulta · ${escapeHtml(diagnostics.operation)}</strong><div class="google-ads-query-diagnostics-head-actions"><span class="google-ads-diagnostic-status ${escapeHtml(diagnostics.status)}">${statusSpinner}${escapeHtml(statusLabels[diagnostics.status] || diagnostics.status)}</span><button type="button" class="google-ads-diagnostic-close" data-google-ads-diagnostics-close aria-label="Fechar diagnóstico" title="Fechar diagnóstico">×</button></div></div><div class="google-ads-query-diagnostics-current"><div><small>Etapa atual</small><strong data-query-diagnostics-current>${escapeHtml(currentStageLabel + currentStageProgress)}</strong></div><div><small>Tempo total</small><strong data-query-diagnostics-total>—</strong></div><div><small>Tempo nesta etapa</small><strong data-query-diagnostics-step-time>—</strong></div></div><div class="google-ads-query-diagnostics-grid"><details class="google-ads-query-diagnostics-stages-details"><summary>Etapas concluídas (${diagnostics.stages.length})</summary><ul class="google-ads-query-diagnostics-stages">${stages}</ul></details><details class="google-ads-query-diagnostics-accounts"><summary>Tempo por conta (${diagnostics.accounts.length})</summary><ul>${accounts}</ul></details></div><p>Os tempos são desta sessão e não são gravados na base.</p></div>`;
    updateQueryDiagnosticsClock();
  }

  function startQueryDiagnostics(operation, accounts) {
    if (queryDiagnosticsTimer) clearInterval(queryDiagnosticsTimer);
    state.queryDiagnosticsDismissed = false;
    const startedAt = performance.now();
    state.queryDiagnostics = {
      operation,
      status: 'running',
      startedAt,
      finishedAt: null,
      currentStage: 'Preparando consulta',
      progressLabel: '',
      currentStageStartedAt: startedAt,
      stages: [],
      accounts: accounts.map(account => ({ name: account.name, status: 'queued', phase: '', apiMs: null, validationMs: null, totalMs: null, error: '' })),
    };
    renderQueryDiagnostics();
    queryDiagnosticsTimer = setInterval(updateQueryDiagnosticsClock, 1000);
  }

  function setQueryDiagnosticStage(label) {
    const diagnostics = state.queryDiagnostics;
    if (!diagnostics || diagnostics.status !== 'running') return;
    const now = performance.now();
    if (diagnostics.currentStage) {
      addQueryDiagnosticStage(diagnostics.currentStage, now - diagnostics.currentStageStartedAt, 'Concluída');
    }
    diagnostics.currentStage = label;
    diagnostics.progressLabel = '';
    diagnostics.currentStageStartedAt = now;
    renderQueryDiagnostics();
  }

  function updateQueryDiagnosticProgress(label) {
    const diagnostics = state.queryDiagnostics;
    if (!diagnostics || diagnostics.status !== 'running') return;
    diagnostics.progressLabel = label;
    renderQueryDiagnostics();
  }

  function recordQueryDiagnosticMeasurement(label, elapsedMs) {
    const diagnostics = state.queryDiagnostics;
    if (!diagnostics) return;
    addQueryDiagnosticStage(label, elapsedMs, 'Concluída');
    renderQueryDiagnostics();
  }

  function recordCaptureStorageTimings(timings = {}) {
    const labels = [
      ['databaseOpenMs', 'Abrir IndexedDB'],
      ['baseReadMs', 'Ler base operacional'],
      ['captureTransformMs', 'Calcular captura e histórico'],
      ['billingAggregationMs', 'Calcular Faturamento'],
      ['transactionCommitMs', 'Confirmar gravação no IndexedDB'],
      ['overviewRefreshMs', 'Atualizar Visão Geral'],
    ];
    let recorded = false;
    for (const [key, label] of labels) {
      const elapsedMs = Number(timings?.[key]);
      if (!Number.isFinite(elapsedMs) || (key === 'overviewRefreshMs' && elapsedMs <= 0)) continue;
      addQueryDiagnosticStage(label, elapsedMs, 'Concluída');
      recorded = true;
    }
    if (recorded) renderQueryDiagnostics();
  }

  function addQueryDiagnosticStage(label, elapsedMs, statusLabel) {
    const diagnostics = state.queryDiagnostics;
    if (!diagnostics) return;
    const existing = diagnostics.stages.find(stage => stage.label === label);
    if (existing) {
      existing.elapsedMs += Math.max(0, elapsedMs);
      existing.samples = (existing.samples || 1) + 1;
      existing.statusLabel = statusLabel;
    } else {
      diagnostics.stages.push({ label, elapsedMs: Math.max(0, elapsedMs), samples: 1, statusLabel });
    }
  }

  function startQueryDiagnosticAccount(index) {
    const account = state.queryDiagnostics?.accounts[index];
    if (!account) return performance.now();
    account.status = 'running';
    account.phase = 'Preparando';
    account.startedAt = performance.now();
    renderQueryDiagnostics();
    return account.startedAt;
  }

  function updateQueryDiagnosticAccount(index, changes) {
    const account = state.queryDiagnostics?.accounts[index];
    if (!account) return;
      Object.assign(account, changes);
    renderQueryDiagnostics();
  }

  function finishQueryDiagnostics(status = 'complete') {
    const diagnostics = state.queryDiagnostics;
    if (!diagnostics) return;
    const now = performance.now();
    if (diagnostics.currentStage) {
      addQueryDiagnosticStage(diagnostics.currentStage, now - diagnostics.currentStageStartedAt, status === 'failed' ? 'Interrompida' : status === 'partial' ? 'Parcial' : 'Concluída');
    }
    diagnostics.currentStage = '';
    diagnostics.progressLabel = '';
    diagnostics.currentStageStartedAt = null;
    diagnostics.status = status;
    diagnostics.finishedAt = now;
    if (queryDiagnosticsTimer) clearInterval(queryDiagnosticsTimer);
    queryDiagnosticsTimer = null;
    renderQueryDiagnostics();
  }

  function yieldToBrowser() {
    return new Promise(resolve => setTimeout(resolve, 0));
  }

  function captureWindowLabel(days = state.captureWindowDays) {
    if (String(days) === 'yesterday') return 'Ontem';
    return Number(days) === 1 ? 'Hoje' : `Últimos ${Number(days)} dias`;
  }

  function previousDate(date) {
    const value = new Date(`${date}T00:00:00.000Z`);
    value.setUTCDate(value.getUTCDate() - 1);
    return value.toISOString().slice(0, 10);
  }

  function updateCaptureWindowLabels() {
    const label = captureWindowLabel();
    const feedLabel = String(state.captureWindowDays) === 'yesterday' ? 'Ontem (São Paulo)' : label;
    const previewLabel = String(state.captureWindowDays) === 'yesterday' ? 'Ontem (São Paulo)' : label;
    feedTodayButton.textContent = `Alimentar API · ${feedLabel}`;
    normalizedPreviewButton.textContent = `Prévia normalizada · ${previewLabel}`;
    const accountCount = state.accounts?.accounts.length;
    feedAllAccountsButton.textContent = state.accounts
      ? accountCount ? `Alimentar todas as ${accountCount} contas · ${feedLabel}` : `Alimentar todas as contas · ${feedLabel}`
      : `Carregar e alimentar todas as contas · ${feedLabel}`;
  }

  function updateCloseoutDateLabel() {
    try {
      const date = previousDate(strictTodayInTimeZone('America/Sao_Paulo'));
      state.closeoutDate = date;
      closeoutDateLabel.textContent = `Data do fechamento: ${date}`;
    } catch (error) {
      state.closeoutDate = '';
      closeoutDateLabel.textContent = error.message || 'Não foi possível determinar D−1 em São Paulo.';
    }
  }

  function setMessage(value, isError = false) {
    state.message = value;
    state.messageError = isError;
    message.textContent = value;
    message.classList.toggle('error', isError);
    message.classList.toggle('success', Boolean(value) && !isError);
  }

  function directoryDateLabel(value) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? 'horário indisponível' : date.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
  }

  function renderTrackingAudit() {
    if (state.trackingAuditPending && state.trackingAuditReports?.length === 0) {
      trackingAuditResults.textContent = state.trackingAuditMessage || 'Consultando a configuração do Google Ads…';
      trackingAuditResults.classList.remove('is-error');
      return;
    }
    if (!state.trackingAuditReports) {
      trackingAuditResults.textContent = state.trackingAuditPending
        ? state.trackingAuditMessage || 'Consultando a configuração do Google Ads…'
        : 'Selecione uma ou mais contas no seletor abaixo e consulte a cobertura.';
      trackingAuditResults.classList.toggle('is-error', false);
      return;
    }
    const labels = { covered: 'Detectada nas rotas avaliadas', partial: 'Parcial', missing: 'Não localizada', review: 'Revisar configuração', inconclusive: 'Inconclusivo' };
    const campaigns = state.trackingAuditReports.flatMap(report => (Array.isArray(report.campaigns) ? report.campaigns : []).map(campaign => ({ ...campaign, accountName: report.accountName, customerId: report.customer_id })));
    const counts = campaigns.reduce((result, campaign) => { result[campaign.coverage_status] = (result[campaign.coverage_status] || 0) + 1; return result; }, {});
    const allFailed = state.trackingAuditFailures.length > 0 && state.trackingAuditReports.length === 0;
    const someFailed = state.trackingAuditFailures.length > 0 && state.trackingAuditReports.length > 0;
    const summary = allFailed
      ? 'Nenhuma consulta foi concluída; não há um resultado de cobertura para exibir.'
      : `${campaigns.length} campanha(s) ENABLED · ${counts.covered || 0} com parâmetro em todas as rotas avaliadas · ${(counts.partial || 0) + (counts.missing || 0) + (counts.review || 0) + (counts.inconclusive || 0)} para revisar${someFailed ? ` · ${state.trackingAuditFailures.length} conta(s) com falha` : ''}`;
    const failures = state.trackingAuditFailures.length
      ? `<div class="google-ads-tracking-audit-failure"><p>Falha ao consultar ${state.trackingAuditFailures.map(item => escapeHtml(item.accountName)).join(' · ')}.</p><ul>${state.trackingAuditFailures.map(item => {
        const diagnostic = item.diagnostic || {};
        const technical = [
          diagnostic.upstreamHttpStatus ? `HTTP ${diagnostic.upstreamHttpStatus}` : '',
          ...(Array.isArray(diagnostic.googleErrorCodes) ? diagnostic.googleErrorCodes : []),
          diagnostic.googleStatus || '',
          ...(Array.isArray(diagnostic.fieldPaths) && diagnostic.fieldPaths.length ? [`Campos: ${diagnostic.fieldPaths.join(', ')}`] : []),
          diagnostic.id ? `Diagnóstico ${diagnostic.id}` : '',
        ].filter(Boolean);
        return `<li><strong>${escapeHtml(item.accountName)}</strong>: ${escapeHtml(item.reason)}${technical.length ? `<small>${technical.map(escapeHtml).join(' · ')}</small>` : ''}</li>`;
      }).join('')}</ul></div>`
      : '';
    const rows = campaigns.map(campaign => {
      const status = labels[campaign.coverage_status] || labels.inconclusive;
      const sources = Array.isArray(campaign.tracking_sources) && campaign.tracking_sources.length
        ? campaign.tracking_sources.map(escapeHtml).join(' · ') : 'Nenhuma identificada';
      return `<tr><td><strong>${escapeHtml(campaign.accountName)}</strong><small>${escapeHtml(campaign.customerId)}</small></td><td><strong>${escapeHtml(campaign.campaign_name)}</strong><small>${escapeHtml(campaign.campaign_id)} · ${escapeHtml(campaign.channel_type || 'Canal não informado')}</small></td><td><span class="google-ads-tracking-audit-status is-${escapeHtml(campaign.coverage_status || 'inconclusive')}">${escapeHtml(status)}</span><small>${escapeHtml(campaign.coverage_detail || '')}</small></td><td>${integer(campaign.tracked_paths)} / ${integer(campaign.checked_paths)}<small>${integer(campaign.missing_paths)} sem parâmetro · ${integer(campaign.review_paths)} inconclusivas</small></td><td>${sources}</td><td>${integer(campaign.override_settings_count)}</td></tr>`;
    }).join('');
    trackingAuditResults.classList.toggle('is-error', !campaigns.length && state.trackingAuditFailures.length > 0);
    const emptyMessage = allFailed
      ? 'A consulta falhou em todas as contas selecionadas; confira os códigos e campos do diagnóstico acima.'
      : someFailed
        ? 'Nenhuma campanha ENABLED foi retornada pelas contas consultadas com sucesso; as falhas acima ainda precisam ser analisadas.'
        : 'Nenhuma campanha ENABLED foi encontrada nas contas consultadas.';
    trackingAuditResults.innerHTML = `<p class="google-ads-tracking-audit-summary">${escapeHtml(summary)}${state.trackingAuditCompletedAt ? ` · Consultada em ${escapeHtml(directoryDateLabel(state.trackingAuditCompletedAt))}` : ''}</p>${failures}${campaigns.length ? `<div class="google-ads-table-wrap"><table class="google-ads-table google-ads-tracking-audit-table"><thead><tr><th>Conta</th><th>Campanha ativa</th><th>Resultado</th><th>Rotas avaliadas</th><th>Origem detectada</th><th>Configurações inferiores</th></tr></thead><tbody>${rows}</tbody></table></div>` : `<p class="google-ads-directory-empty">${escapeHtml(emptyMessage)}</p>`}`;
  }

  async function runTrackingAudit() {
    if (!state.tokenReady) {
      state.trackingAuditReports = [];
      state.trackingAuditFailures = [{ accountName: 'Integração', reason: 'Configure o token compartilhado nas configurações globais.' }];
      renderTrackingAudit();
      return;
    }
    const accounts = selectedAccounts();
    if (!accounts.length) {
      state.trackingAuditReports = [];
      state.trackingAuditFailures = [{ accountName: 'Contas selecionadas', reason: 'Selecione ao menos uma conta.' }];
      renderTrackingAudit();
      return;
    }
    state.trackingAuditPending = true;
    state.trackingAuditReports = [];
    state.trackingAuditFailures = [];
    state.trackingAuditCompletedAt = '';
    renderTrackingAudit();
    syncButtonAvailability();
    try {
      for (let index = 0; index < accounts.length; index++) {
        const account = accounts[index];
        state.trackingAuditMessage = `Consultando ${index + 1} de ${accounts.length}: ${account.name}…`;
        renderTrackingAudit();
        try {
          const report = await fetchGoogleAdsCampaignTrackingCoverage({ managerCustomerId: account.managerCustomerId, customerId: account.customerId });
          state.trackingAuditReports.push({ ...report, accountName: account.name });
        } catch (error) {
          state.trackingAuditFailures.push({ accountName: account.name, reason: error?.message || 'Falha na consulta.', diagnostic: error?.diagnostic || null });
        }
        renderTrackingAudit();
      }
      state.trackingAuditCompletedAt = new Date().toISOString();
      state.trackingAuditMessage = '';
      renderTrackingAudit();
    } finally {
      state.trackingAuditPending = false;
      syncButtonAvailability();
    }
  }

  function visibleAccounts() {
    if (!state.accounts) return [];
    return state.accounts.accounts.filter(account => (account.managerCustomerId ?? 'direct') === state.selectedManagerKey);
  }

  function summarizeD0Comparison(comparison = state.d0Comparison) {
    const accounts = Array.isArray(comparison?.accounts) ? comparison.accounts : [];
    const changedCount = accounts.reduce((sum, account) => sum + (account.changes || []).filter(row => row.kind === 'changed').length, 0);
    const comparableCampaignCount = accounts.reduce((sum, account) => sum + (Number(account.unchangedRows) || 0) + (account.changes || []).filter(row => row.kind === 'changed').length, 0);
    const allBaselinesComparable = accounts.length > 0 && accounts.every(account => account.baselineStatus === 'available'
      && account.baselineComplete
      && account.currencyMatches
      && Number(account.currentOnlyRows || 0) === 0
      && Number(account.previousOnlyRows || 0) === 0);
    return {
      changedCount,
      comparableCampaignCount,
      noDifferences: allBaselinesComparable && comparableCampaignCount > 0 && changedCount === 0,
    };
  }

  function d0SaveActionLabel() {
    if (!state.pendingD0Capture) return 'Atualizar base';
    const summary = summarizeD0Comparison();
    if (summary.noDifferences) return 'Registrar execução sem diferenças';
    if (!summary.changedCount && !summary.comparableCampaignCount) return 'Registrar consulta';
    return 'Atualizar base';
  }

  function syncButtonAvailability() {
    const accounts = visibleAccounts();
    const selectedCount = selectedAccounts().length;
    const queryPending = state.accountsPending || state.reportPending || state.searchTermsPending || state.trackingAuditPending;
    const available = state.tokenReady && selectedCount > 0;
    closeoutPreviewButton.disabled = !state.tokenReady || queryPending || typeof onPreviewDailyCaptures !== 'function';
    closeoutPreviewButton.textContent = state.closeoutRunning && state.closeoutQueryMode === 'all' ? 'Consultando todas…' : 'Ver diferenças · todas';
    closeoutActivePreviewButton.disabled = !state.tokenReady || queryPending || typeof onPreviewDailyCaptures !== 'function';
    closeoutActivePreviewButton.textContent = state.closeoutRunning && state.closeoutQueryMode === 'active' ? 'Consultando ativas…' : 'Ver diferenças · ativas';
    closeoutSaveButton.hidden = !state.pendingClosure;
    closeoutSaveButton.disabled = !state.pendingClosure || queryPending || typeof onSaveDailyCaptures !== 'function';
    d0AllPreviewButton.disabled = !state.tokenReady || queryPending || !state.accounts?.accounts?.length;
    d0AllPreviewButton.textContent = state.d0Comparison?.pending && state.d0QueryMode === 'all' ? 'Consultando API Google…' : 'Atualizar API Google manualmente · todas';
    d0ActivePreviewButton.disabled = !state.tokenReady || queryPending || !state.accounts?.accounts?.length;
    d0ActivePreviewButton.textContent = state.d0Comparison?.pending && state.d0QueryMode === 'active' ? 'Consultando campanhas ativas na API Google…' : 'Atualizar API Google manualmente · ativas';
    d0SaveActionsArea.hidden = !state.pendingD0Capture;
    d0SaveButton.textContent = d0SaveActionLabel();
    d0SaveButton.disabled = !state.pendingD0Capture || queryPending || typeof onSaveDailyCaptures !== 'function';
    feedAllAccountsButton.disabled = !state.tokenReady || queryPending || typeof onSaveDailyCaptures !== 'function';
    reportButton.disabled = !available || queryPending;
    dailyReportButton.disabled = !available || queryPending;
    searchTermsButton.disabled = !available || queryPending;
    searchTermsButton.textContent = state.searchTermsPending ? 'Consultando termos…' : 'Consultar termos de pesquisa';
    trackingAuditButton.disabled = !available || queryPending;
    trackingAuditButton.textContent = state.trackingAuditPending ? 'Consultando cobertura…' : 'Consultar cobertura';
    normalizedPreviewButton.disabled = !available || queryPending || typeof onPreviewDailyCaptures !== 'function';
    feedTodayButton.disabled = !available || queryPending || typeof onSaveDailyCaptures !== 'function';
    last7DaysButton.disabled = queryPending;
    managerSelect.disabled = !state.accounts?.managers.length || queryPending;
    dateFromInput.disabled = queryPending;
    dateToInput.disabled = queryPending;
    captureWindowSelect.disabled = queryPending;
    accountOptions.querySelectorAll('input[type="checkbox"]').forEach(input => { input.disabled = queryPending; });
    const pickerDisabled = accounts.length === 0 || queryPending;
    accountPicker.classList.toggle('disabled', pickerDisabled);
    accountPicker.setAttribute('aria-disabled', String(pickerDisabled));
    accountSummary.tabIndex = pickerDisabled ? -1 : 0;
    if (pickerDisabled) accountPicker.open = false;
    selectAllAccountsButton.disabled = pickerDisabled || selectedCount === accounts.length;
    clearAccountsButton.disabled = selectedCount === 0 || queryPending;
  }

  function updateAccountOptions({ selectAll = false } = {}) {
    const accounts = visibleAccounts();
    const visibleIds = new Set(accounts.map(account => account.customerId));
    if (selectAll) state.selectedCustomerIds = new Set(visibleIds);
    else state.selectedCustomerIds = new Set([...state.selectedCustomerIds].filter(id => visibleIds.has(id)));
    accountOptions.innerHTML = accounts.length
      ? accounts.map(account => `<label class="google-ads-account-option"><input type="checkbox" value="${escapeHtml(account.customerId)}" ${state.selectedCustomerIds.has(account.customerId) ? 'checked' : ''} ${state.accountsPending || state.reportPending || state.searchTermsPending || state.trackingAuditPending ? 'disabled' : ''}><span><strong>${escapeHtml(account.name)}</strong><small>${escapeHtml(account.customerId)} · ${escapeHtml(account.currencyCode)}</small></span></label>`).join('')
      : '<div class="google-ads-account-empty">Nenhuma conta disponível nesta MCC.</div>';
    const selectedCount = state.selectedCustomerIds.size;
    accountSummary.textContent = accounts.length
      ? selectedCount === accounts.length ? `Todas as ${accounts.length} contas selecionadas` : `${selectedCount} de ${accounts.length} contas selecionadas`
      : 'Nenhuma conta disponível';
    const queryPending = state.accountsPending || state.reportPending || state.searchTermsPending || state.trackingAuditPending;
    const pickerDisabled = accounts.length === 0 || queryPending;
    accountPicker.classList.toggle('disabled', pickerDisabled);
    accountPicker.setAttribute('aria-disabled', String(pickerDisabled));
    accountSummary.tabIndex = pickerDisabled ? -1 : 0;
    if (pickerDisabled) accountPicker.open = false;
    selectAllAccountsButton.disabled = pickerDisabled || selectedCount === accounts.length;
    clearAccountsButton.disabled = selectedCount === 0 || queryPending;
  }

  function updateManagerOptions() {
    const managers = state.accounts?.managers || [];
    managerSelect.innerHTML = managers.length
      ? managers.map(manager => `<option value="${escapeHtml(managerKey(manager))}">${escapeHtml(manager.name)}${manager.customerId ? ` · ${escapeHtml(manager.customerId)}` : ''}</option>`).join('')
      : '<option value="">Nenhuma MCC acessível</option>';
    state.selectedManagerKey = managers.length ? managerKey(managers[0]) : '';
    managerSelect.value = state.selectedManagerKey;
    managerSelect.disabled = managers.length === 0 || state.accountsPending;
    updateAccountOptions({ selectAll: true });
  }

  function selectedAccounts() {
    return visibleAccounts().filter(account => state.selectedCustomerIds.has(account.customerId));
  }

  function clearReports() {
    state.report = null;
    state.dailyReport = null;
    state.dailyComparison = null;
    state.captureDiff = null;
    state.d0Comparison = null;
    state.pendingD0Capture = null;
    state.d0ComparisonPageLimit = GOOGLE_ADS_INITIAL_RENDER_ROWS;
    state.dailyMode = null;
    state.pendingClosure = null;
    state.closeoutSavedAt = '';
    state.reportFailures = [];
    state.dailyFailures = [];
    state.searchTermsReports = null;
    state.searchTermsFailures = [];
    state.searchTermsPending = false;
    state.searchTermsProgress = '';
    state.searchTermsTotalAccounts = 0;
    state.searchTermsDateFrom = '';
    state.searchTermsDateTo = '';
    state.searchTermsVisibleCount = GOOGLE_ADS_SEARCH_TERMS_PAGE_SIZE;
    searchTermsArea.hidden = true;
    searchTermsArea.innerHTML = '';
    state.reportPageLimits.clear();
    state.capturePreviewDetailsOpen = false;
    state.operationalDiffOpen = false;
    d0ComparisonArea.hidden = true;
    d0ComparisonArea.innerHTML = '';
  }

  function renderedRowCount(report, kind, total) {
    const limit = state.reportPageLimits.get(`${kind}:${report.customerId}`) || GOOGLE_ADS_INITIAL_RENDER_ROWS;
    return Math.min(total, limit);
  }

  function renderLoadMoreRows(report, kind, total, shown) {
    if (shown >= total) return '';
    const nextCount = Math.min(GOOGLE_ADS_RENDER_PAGE_SIZE, total - shown);
    return `<div class="google-ads-load-more-wrap"><button class="btn google-ads-load-more" type="button" data-google-ads-load-more="${escapeHtml(kind)}" data-customer-id="${escapeHtml(report.customerId)}">Carregar mais ${nextCount} · ${shown.toLocaleString('pt-BR')} de ${total.toLocaleString('pt-BR')}</button></div>`;
  }

  function dailySummaryCards(report) {
    const summary = report.summary;
    const kpis = [
      ['Impressões', integer(summary.impressions)],
      ['Cliques', integer(summary.clicks)],
      ['CTR', percentRatio(summary.ctr)],
      ['CPC médio', money(summary.averageCpcMicros, report.currencyCode)],
      ['Custo', money(summary.costMicros, report.currencyCode)],
      ['Conversões', Number(summary.conversions || 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 })],
      ['CPA', money(summary.costPerConversionMicros, report.currencyCode)],
      ['Valor conv.', money(summary.conversionsValue * 1_000_000, report.currencyCode)],
    ];
    return `<div class="google-ads-kpis">${kpis.map(([label, value]) => `<div class="google-ads-kpi"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`).join('')}</div>`;
  }

  function comparisonMetricCell(metric, formatter, status) {
    if (!metric) return '<td class="google-ads-compare-metric">API —<br>MCC —<br>Δ —</td>';
    const apiValue = formatter(metric.api, false, 'api');
    const manifestValue = formatter(metric.manifest, false, 'manifest');
    const delta = metric.state === 'compared'
      ? formatter(metric.delta, true, 'delta')
      : metric.state === 'currency_mismatch' ? 'moedas diferentes'
        : metric.state === 'mcc_missing' ? 'sem par MCC'
          : metric.state === 'api_missing' ? 'sem linha API'
            : metric.state === 'manifest_not_observed' ? 'MCC sem observação' : 'sem comparação';
    const deltaClass = metric.state === 'compared' ? `google-ads-compare-delta ${status}` : 'google-ads-compare-delta unavailable';
    return `<td class="google-ads-compare-metric"><span>API ${escapeHtml(apiValue)}</span><span>MCC ${escapeHtml(manifestValue)}</span><strong class="${deltaClass}">Δ ${escapeHtml(delta)}</strong></td>`;
  }

  function comparisonStatus(status) {
    const labels = {
      match: 'Confere', difference: 'Diferença', partial: 'Parcial', inconclusive: 'Inconclusivo',
      ambiguous: 'Nome duplicado', api_only: 'Sem par MCC', mcc_only: 'Sem linha API', manifest_not_observed: 'MCC sem observação',
    };
    return `<span class="google-ads-compare-status ${escapeHtml(status)}">${escapeHtml(labels[status] || status)}</span>`;
  }

  function captureDiffValue(cell, type, report, isNew = false) {
    if (cell == null) return isNew ? 'Sem registro' : 'Sem dado';
    const value = cell && typeof cell === 'object' && Object.hasOwn(cell, 'value') ? cell.value : cell;
    if (value == null || value === '') return cell?.zeroEvidence ? 'Sem valor (zero inferido)' : 'Sem dado';
    if (type === 'integer') return integer(value);
    if (type === 'decimal') return Number(value).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
    if (type === 'percent') return percentRatio(Number(value));
    if (type === 'money-brl') return moneyAmount(Number(value), 'BRL');
    if (type === 'money-account') return moneyAmount(Number(value), cell?.currencyCode || report.currencyCode);
    if (type === 'status') return ({ ativa: 'Ativa', pausada: 'Pausada', historico: 'Histórica' })[String(value)] || campaignStatus(value);
    return String(value);
  }

  function renderCapturePreviewDiff(reports) {
    const diffs = state.captureDiff?.accounts || [];
    if (!diffs.length) return '<div class="google-ads-no-rows">Não consegui montar a comparação com os dados operacionais atuais. Nenhuma captura foi gravada.</div>';
    const reportByScope = new Map((reports || []).map(report => [`${report.managerCustomerId || 'direct'}|${report.customerId}`, report]));
    const scoped = diffs.map(diff => ({ diff, report: reportByScope.get(`${diff.managerCustomerId || 'direct'}|${diff.customerId}`) }))
      .filter(item => item.report);
    const changed = scoped.flatMap(({ diff, report }) => diff.changed.map(row => ({ ...row, report })))
      .sort((left, right) => left.date.localeCompare(right.date)
        || String(left.report.accountName || left.report.customerId).localeCompare(String(right.report.accountName || right.report.customerId), 'pt-BR')
        || left.campaignName.localeCompare(right.campaignName, 'pt-BR'));
    const total = diffs.reduce((sum, diff) => ({
      unchangedRows: sum.unchangedRows + diff.unchangedRows,
      uncoupledRows: sum.uncoupledRows + diff.unmappedRows + diff.ambiguousRows + diff.notProjectedRows,
      capturedRows: sum.capturedRows + diff.capturedRows,
    }), { unchangedRows: 0, uncoupledRows: 0, capturedRows: 0 });
    const newRows = changed.filter(row => row.isNew).length;
    const updatedRows = changed.length - newRows;
    const summary = [
      ['partial', 'Novos registros diários', newRows],
      ['difference', 'Registros atualizados', updatedRows],
      ['', 'Sem diferença', total.unchangedRows],
      ['partial', 'Fora da projeção segura', total.uncoupledRows],
    ].filter(([, , count]) => count > 0).map(([kind, label, count]) => `<span class="google-ads-compare-count ${kind}">${escapeHtml(label)}: ${integer(count)}</span>`).join('')
      || '<span class="google-ads-compare-count">Nenhuma linha retornada</span>';
    const limit = state.reportPageLimits.get('capture-diff-all') || GOOGLE_ADS_INITIAL_RENDER_ROWS;
    const shown = Math.min(changed.length, limit);
    const rows = state.capturePreviewDetailsOpen ? changed.slice(0, shown).map(row => {
      const report = row.report;
      return `<tr class="google-ads-capture-diff-row ${row.isNew ? 'new' : 'changed'}"><td>${escapeHtml(row.date)}</td><td class="google-ads-compare-campaign"><strong>${escapeHtml(report.accountName || `Conta ${report.customerId}`)}</strong><small>${escapeHtml(report.customerId)} · ${escapeHtml(report.currencyCode)}</small></td><td class="google-ads-compare-campaign"><strong>${escapeHtml(row.campaignName)}</strong><small>ID Google Ads ${escapeHtml(row.campaignId)}</small></td><td><span class="google-ads-compare-status ${row.isNew ? 'partial' : 'difference'}">${row.isNew ? 'Nova linha' : 'Atualização'}</span></td><td>${row.changes.map(change => `<div class="google-ads-capture-diff-field"><strong>${escapeHtml(change.label)}</strong><span>${escapeHtml(captureDiffValue(change.before, change.type, report, row.isNew))} <b aria-hidden="true">→</b> ${escapeHtml(captureDiffValue(change.after, change.type, report))}</span></div>`).join('')}</td></tr>`;
    }).join('') : '';
    const noChanges = total.capturedRows === 0
      ? '<div class="google-ads-no-rows">A consulta não retornou linhas diárias nesta janela. Isso não confirma que os valores sejam zero.</div>'
      : changed.length === 0 && total.unchangedRows === 0
        ? '<div class="google-ads-no-rows">As linhas consultadas não têm vínculo seguro para projetar mudanças.</div>'
        : '<div class="google-ads-no-rows">Nenhum valor projetado pela API difere da fonte operacional atual nas linhas comparáveis.</div>';
    const loadMore = state.capturePreviewDetailsOpen && shown < changed.length
      ? `<div class="google-ads-load-more-wrap"><button class="btn google-ads-load-more" type="button" data-google-ads-load-more="capture-diff-all">Carregar mais ${Math.min(GOOGLE_ADS_RENDER_PAGE_SIZE, changed.length - shown)} · ${shown.toLocaleString('pt-BR')} de ${changed.length.toLocaleString('pt-BR')}</button></div>`
      : '';
    const sourceMode = diffs[0]?.sourceMode || 'fonte operacional atual';
    const details = changed.length
      ? `<details class="google-ads-preview-details" data-google-ads-preview-details ${state.capturePreviewDetailsOpen ? 'open' : ''}><summary>Ver campos das ${integer(changed.length)} linhas propostas</summary>${state.capturePreviewDetailsOpen ? `<div class="google-ads-preview-detail-body"><div class="google-ads-table-wrap"><table class="google-ads-table google-ads-capture-diff-table"><thead><tr><th>Data</th><th>Conta</th><th>Campanha</th><th>Tipo</th><th>Campo · atual → com API</th></tr></thead><tbody>${rows}</tbody></table></div>${loadMore}<p class="google-ads-compare-footnote">Uma nova linha significa que ainda não havia registro diário para aquela campanha e data; não significa que a campanha foi criada agora. Campo ausente permanece sem alteração. Valores monetários são exibidos em reais.</p></div>` : ''}</details>`
      : noChanges;
    return `<p>Fonte atual: <strong>${escapeHtml(sourceMode)}</strong>. Prévia sem gravação.</p><div class="google-ads-compare-summary">${summary}</div>${changed.length ? '<p>“Novos registros diários” são linhas de campanha/data sem registro anterior.</p>' : ''}${details}`;
  }

  function numericCaptureCell(cell) {
    const value = cell && typeof cell === 'object' && Object.hasOwn(cell, 'value') ? cell.value : cell;
    if (value == null || value === '') return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }

  function hasVisibleMetricChange(row) {
    return Object.values(row.metrics || {}).some(pair => {
      const before = numericCaptureCell(pair.before), after = numericCaptureCell(pair.after);
      if (before != null && after != null) return Math.abs(after - before) > 0.004;
      return before == null && after != null && after > 0;
    });
  }

  function renderCaptureMetric(pair, metric) {
    const before = numericCaptureCell(pair.before), after = numericCaptureCell(pair.after);
    const format = value => metric === 'cost' ? moneyAmount(value, 'BRL') : integer(value);
    if (before != null && after != null) {
      const delta = after - before;
      if (Math.abs(delta) <= 0.004) return '<span title="Sem diferença neste campo">—</span>';
      const displayed = metric === 'cost'
        ? `${delta > 0 ? '+' : delta < 0 ? '−' : ''}${format(Math.abs(delta))}`
        : `${delta > 0 ? '+' : delta < 0 ? '−' : ''}${format(Math.abs(delta))}`;
      return `<span title="Antes: ${escapeHtml(format(before))} · API: ${escapeHtml(format(after))}">${escapeHtml(displayed)}</span>`;
    }
    if (before == null && after != null && after > 0) {
      return `<span title="Não havia valor anterior; este é o valor retornado pela API">— → ${escapeHtml(format(after))}</span>`;
    }
    return '<span title="Sem par anterior comparável">—</span>';
  }

  function renderApiMetricDiff(reports) {
    const diffs = state.captureDiff?.accounts || [];
    if (!diffs.length) return '<div class="google-ads-no-rows">Não consegui comparar a prévia com os dados operacionais. Nenhuma captura foi gravada.</div>';
    const reportByScope = new Map((reports || []).map(report => [`${report.managerCustomerId || 'direct'}|${report.customerId}`, report]));
    const scoped = diffs.map(diff => ({ diff, report: reportByScope.get(`${diff.managerCustomerId || 'direct'}|${diff.customerId}`) })).filter(item => item.report);
    const changed = scoped.flatMap(({ diff, report }) => diff.changed.map(row => ({ ...row, report })))
      .sort((left, right) => left.date.localeCompare(right.date)
        || String(left.report.accountName || left.report.customerId).localeCompare(String(right.report.accountName || right.report.customerId), 'pt-BR')
        || left.campaignName.localeCompare(right.campaignName, 'pt-BR'));
    const metricFieldKeys = new Set(['B', 'C', 'F', 'G', 'I', 'J', 'K', 'L', 'O', 'P', 'R']);
    const configurationFieldKeys = new Set(['M', 'N', 'Q', 'status']);
    const metricRows = changed.filter(row => row.changes.some(change => metricFieldKeys.has(change.key)));
    const otherRows = changed.filter(row => row.changes.some(change => configurationFieldKeys.has(change.key)));
    const visibleRows = changed;
    const unchanged = diffs.reduce((sum, diff) => sum + diff.unchangedRows, 0);
    const unmapped = diffs.reduce((sum, diff) => sum + diff.unmappedRows + diff.ambiguousRows + diff.notProjectedRows, 0);
    const summary = [
      ['difference', 'Linhas com diferença nas métricas', metricRows.length],
      ['partial', 'Linhas com configuração/status diferente', otherRows.length],
      ['', 'Sem mudança', unchanged],
      ['partial', 'Sem vínculo seguro', unmapped],
    ].filter(([, , count]) => count > 0).map(([kind, label, count]) => `<span class="google-ads-compare-count ${kind}">${escapeHtml(label)}: ${integer(count)}</span>`).join('')
      || '<span class="google-ads-compare-count">Nenhuma linha diária para comparar</span>';
    const limit = state.reportPageLimits.get('capture-metrics-all') || GOOGLE_ADS_INITIAL_RENDER_ROWS;
    const shown = Math.min(visibleRows.length, limit);
    const rows = visibleRows.slice(0, shown).map(row => {
      const report = row.report;
      const otherChanges = row.changes.filter(change => !['B', 'C', 'O'].includes(change.key));
      const otherContent = otherChanges.length ? otherChanges.map(change => `<div class="google-ads-api-other-change"><strong>${escapeHtml(change.label)}</strong><span>${escapeHtml(captureDiffValue(change.before, change.type, report, row.isNew))} <b aria-hidden="true">→</b> ${escapeHtml(captureDiffValue(change.after, change.type, report))}</span></div>`).join('') : '—';
      return `<tr class="google-ads-api-metric-row"><td>${escapeHtml(row.date)}</td><td class="google-ads-compare-campaign"><strong>${escapeHtml(row.campaignName)}</strong><small>${escapeHtml(report.accountName || `Conta ${report.customerId}`)} · ${escapeHtml(report.customerId)}</small></td><td>${renderCaptureMetric(row.metrics.impressions, 'impressions')}</td><td>${renderCaptureMetric(row.metrics.clicks, 'clicks')}</td><td>${renderCaptureMetric(row.metrics.cost, 'cost')}</td><td class="google-ads-api-other-changes">${otherContent}</td></tr>`;
    }).join('');
    const loadMore = shown < visibleRows.length
      ? `<div class="google-ads-load-more-wrap"><button class="btn google-ads-load-more" type="button" data-google-ads-load-more="capture-metrics-all">Carregar mais ${Math.min(GOOGLE_ADS_RENDER_PAGE_SIZE, visibleRows.length - shown)} · ${shown.toLocaleString('pt-BR')} de ${visibleRows.length.toLocaleString('pt-BR')}</button></div>`
      : '';
    const noChanges = diffs.every(diff => diff.capturedRows === 0)
      ? '<div class="google-ads-no-rows">A API não retornou linhas diárias para esse período. Isso não confirma que os indicadores sejam zero.</div>'
      : '<div class="google-ads-no-rows">Nenhuma diferença comparável foi encontrada. Ausência de linha não foi convertida automaticamente em zero.</div>';
    const periodNote = reports?.some(report => report.businessTimeZone === 'America/Sao_Paulo')
      ? 'Métricas cobrem o dia civil de São Paulo; em contas com outro fuso, a linha MCC de mesma data pode cobrir outro intervalo horário. Status, orçamento, estratégia e qualificação são fotografia atual, não histórico do dia.'
      : 'Status, orçamento, estratégia e qualificação são fotografia atual da configuração, não histórico do dia selecionado.';
    const closeoutSaved = Boolean(state.closeoutSavedAt);
    const writeNote = closeoutSaved ? `Fechamento salvo na base em ${escapeHtml(directoryDateLabel(state.closeoutSavedAt))}.` : 'A prévia não grava dados.';
    return `<p>A tabela reúne diferenças de métricas e dos demais campos entre a API e a fonte atual do Hub. Custo é comparado em reais quando há conversão válida.</p><div class="google-ads-compare-summary">${summary}</div>${visibleRows.length ? `<div class="google-ads-table-wrap"><table class="google-ads-table google-ads-api-metric-diff"><thead><tr><th>Data</th><th>Campanha / conta</th><th>Impressões</th><th>Cliques</th><th>Custo (R$)</th><th>Outras alterações · atual → API</th></tr></thead><tbody>${rows}</tbody></table></div>${loadMore}<p class="google-ads-compare-footnote">Valores de métricas exibem API − fonte atual; “— → valor” indica ausência de registro anterior, não zero. ${escapeHtml(periodNote)} ${writeNote}</p>` : noChanges}`;
  }

  function renderNormalizedPreview(reports) {
    const ranges = [...new Set(reports.map(report => `${report.dateFrom} a ${report.dateTo}`))];
    const isSaoPauloDay = reports.length > 0 && reports.every(report => report.businessTimeZone === 'America/Sao_Paulo' && report.businessDate === report.dateFrom && report.businessDate === report.dateTo);
    const period = isSaoPauloDay ? `Dia civil de São Paulo · ${reports[0].businessDate} · 00:00–23:59` : ranges.length === 1 ? `Período ${ranges[0]}` : 'Período conforme o fuso de cada conta';
    const sourceMode = state.captureDiff?.sourceMode || 'fonte operacional atual';
    const isCloseout = reports.length > 0 && reports.every(report => report.businessTimeZone === 'America/Sao_Paulo' && report.businessDate === report.dateFrom && report.businessDate === report.dateTo);
    const isSaved = Boolean(state.closeoutSavedAt);
    const title = isCloseout ? (isSaved ? 'Fechamento D−1 salvo' : 'Fechamento D−1 · prévia') : 'Alterações da captura API';
    const activeOnly = reports.length > 0 && reports.every(report => report.activeCampaignsOnly === true);
    const activeScopeNote = activeOnly ? '<p class="google-ads-active-filter-note">Filtro ENABLED aplicado pelo Google Ads no momento da consulta. Campanhas que não estão ENABLED agora preservam os dados anteriores; ativas sem linha receberam zero somente com consulta e inventário completos.</p>' : '';
    const displayTitle = activeOnly ? `${title} · somente ativas` : title;
    return `<section class="google-ads-account-result google-ads-normalized-preview"><h3>${displayTitle} <small>comparado com ${escapeHtml(sourceMode)}</small></h3><div class="google-ads-report-meta">${escapeHtml(period)} · ${reports.length.toLocaleString('pt-BR')} conta(s) consultada(s)</div>${activeScopeNote}${isSaved ? '<p class="google-ads-closeout-saved">A base foi atualizada. O Diário MCC e os dados anteriores foram preservados.</p>' : ''}<section class="google-ads-comparison"><h4>Diferenças por campanha</h4>${renderApiMetricDiff(reports)}</section><details class="google-ads-preview-details google-ads-operational-details" data-google-ads-operational-diff ${state.operationalDiffOpen ? 'open' : ''}><summary>Ver impacto completo no sistema, incluindo status e configurações</summary>${state.operationalDiffOpen ? `<div class="google-ads-preview-detail-body">${renderCapturePreviewDiff(reports)}</div>` : ''}</details></section>`;
  }

  function renderDailyComparison(report) {
    if (state.dailyMode === 'normalized-loading') return '<section class="google-ads-comparison"><p>Conferindo configuração, vínculo e agregados. A prévia não grava dados.</p></section>';
    if (state.dailyMode === 'preview-failed') return '<section class="google-ads-comparison"><h4>Prévia normalizada incompleta</h4><p>Pelo menos uma conta falhou durante a consulta. Nenhuma captura foi gravada; corrija o acesso ou a conexão e repita para conferir o lote completo.</p></section>';
    if (state.dailyMode === 'normalized-preview') return '';
    if (state.dailyMode === 'feed') {
      return '<section class="google-ads-comparison"><h4>Captura API · período selecionado</h4><p>Somente as datas da janela escolhida foram consultadas e atualizadas; D0 pode estar parcial. A captura fica separada do Diário MCC, que não foi regravado. A fotografia de status, qualificação e orçamento capturada em D0 é preservada para aquela data; a configuração atual não preenche datas antigas. Custo e valor de conversão ficam na moeda original da conta.</p></section>';
    }
    if (state.dailyMode === 'feed-preview') {
      return '<section class="google-ads-comparison"><h4>Prévia da captura paralela</h4><p>Os resultados abaixo não foram gravados porque pelo menos uma conta falhou ou não foi possível salvar a rodada completa. Corrija o problema e repita a consulta; nenhuma data passada foi alterada.</p></section>';
    }
    if (!state.dailyComparison) {
      return '<section class="google-ads-comparison"><h4>Comparação com o manifesto MCC</h4><p>A comparação será exibida após a consulta diária terminar.</p></section>';
    }
    if (state.dailyComparison.errorMessage) {
      return `<section class="google-ads-comparison"><h4>Comparação com o manifesto MCC</h4><p>Não foi possível montar a comparação: ${escapeHtml(state.dailyComparison.errorMessage)}</p></section>`;
    }
    const comparison = state.dailyComparison?.accounts?.find(item => item.customerId === report.customerId);
    if (!state.dailyComparison?.available) {
      return '<section class="google-ads-comparison"><h4>Comparação com o manifesto MCC</h4><p>Não encontrei dados diários MCC comparáveis nesta sessão do Hub. O período só poderá ser comparado nos dias que já foram importados da MCC.</p></section>';
    }
    if (!comparison?.rows.length) {
      const dates = (comparison?.capturedDates || []).filter(date => date >= report.dateFrom && date <= report.dateTo);
      const mixedSourceNote = comparison?.historyRowsExcluded ? ` ${comparison.historyRowsExcluded} linha(s) que também têm origem na planilha foram excluídas por segurança.` : '';
      const explanation = dates.length
        ? `Há capturas MCC em ${dates.join(', ')}, mas nenhuma campanha retornou linha de comparação para esta conta.${mixedSourceNote}`
        : comparison?.historyRowsExcluded
          ? `${comparison.historyRowsExcluded} linha(s) MCC deste período também têm origem na planilha e foram excluídas para não comparar valores de fonte incerta.`
          : 'Não localizei capturas MCC diárias seguras para esta conta nesse período. O comparativo só usa dias que já foram importados da MCC.';
      return `<section class="google-ads-comparison"><h4>Comparação com o manifesto MCC</h4><p>${escapeHtml(explanation)}</p></section>`;
    }
    const summary = comparison.summary;
    const counts = [
      ['match', 'Confere', summary.match], ['difference', 'Diferenças', summary.difference], ['partial', 'Parcial', summary.partial],
      ['api_only', 'Sem par MCC', summary.api_only], ['mcc_only', 'Sem linha API', summary.mcc_only], ['ambiguous', 'Ambíguo', summary.ambiguous],
      ['manifest_not_observed', 'Sem observação', summary.manifest_not_observed], ['inconclusive', 'Inconclusivo', summary.inconclusive],
    ].filter(([, , count]) => count > 0).map(([key, label, count]) => `<span class="google-ads-compare-count ${key}">${escapeHtml(label)}: ${count}</span>`).join('') || '<span class="google-ads-compare-count">Nenhuma linha comparável</span>';
    const shown = renderedRowCount(report, 'daily-comparison', comparison.rows.length);
    const rows = comparison.rows.slice(0, shown).map(row => `<tr class="google-ads-compare-row ${escapeHtml(row.status)}">
      <td>${escapeHtml(row.date)}</td><td class="google-ads-compare-campaign"><strong>${escapeHtml(row.campaignName)}</strong>${row.apiCampaignId ? `<small>ID API ${escapeHtml(row.apiCampaignId)}</small>` : ''}</td>
      <td>${comparisonStatus(row.status)}${row.reason ? `<small class="google-ads-compare-reason">${escapeHtml(row.reason)}</small>` : ''}</td>
      ${comparisonMetricCell(row.metrics.impressions, (value, signed = false) => value == null ? '—' : `${signed && value > 0 ? '+' : ''}${integer(value)}`, row.status)}
      ${comparisonMetricCell(row.metrics.clicks, (value, signed = false) => value == null ? '—' : `${signed && value > 0 ? '+' : ''}${integer(value)}`, row.status)}
      ${comparisonMetricCell(row.metrics.conversions, (value, signed = false) => value == null ? '—' : `${signed && value > 0 ? '+' : ''}${Number(value).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}`, row.status)}
      ${comparisonMetricCell(row.metrics.cost, (value, signed = false, side = 'api') => {
        if (value == null) return '—';
        const currencyCode = side === 'manifest' ? row.manifestCurrencyCode : row.apiCurrencyCode || report.currencyCode;
        if (!currencyCode) return `${Number(value).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} (moeda não identificada)`;
        const amount = moneyAmount(signed ? Math.abs(value) : value, currencyCode);
        return signed && value !== 0 ? `${value > 0 ? '+' : '−'}${amount}` : amount;
      }, row.status)}
      ${comparisonMetricCell(row.metrics.conversionValue, (value, signed = false, side = 'api') => {
        if (value == null) return '—';
        const currencyCode = side === 'manifest' ? row.manifestCurrencyCode : row.apiCurrencyCode || report.currencyCode;
        if (!currencyCode) return `${Number(value).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} (moeda não identificada)`;
        const amount = moneyAmount(signed ? Math.abs(value) : value, currencyCode);
        return signed && value !== 0 ? `${value > 0 ? '+' : '−'}${amount}` : amount;
      }, row.status)}
    </tr>`).join('');
    const dates = comparison.capturedDates.filter(date => date >= report.dateFrom && date <= report.dateTo);
    const excludedHistoryNote = comparison.historyRowsExcluded
      ? ` ${comparison.historyRowsExcluded} linha(s) MCC que também têm origem na planilha foram excluídas desta comparação.`
      : '';
    return `<section class="google-ads-comparison"><h4>Comparação com o manifesto MCC</h4>
      <p>Visão diária: cada linha representa uma campanha em uma data; a mesma campanha pode aparecer em dias diferentes sem ser duplicata. Dias MCC disponíveis no recorte: ${escapeHtml(dates.join(', '))}. Pareamento por ID completo da conta + nome completo exato da campanha + data. As métricas abaixo não são gravadas.${escapeHtml(excludedHistoryNote)}</p>
      <div class="google-ads-compare-summary">${counts}</div>
       <div class="google-ads-table-wrap"><table class="google-ads-table google-ads-compare-table"><thead><tr><th>Data</th><th>Campanha</th><th>Resultado</th><th>Impressões · API / MCC / Δ</th><th>Cliques · API / MCC / Δ</th><th>Conversões · API / MCC / Δ</th><th>Custo · API / MCC / Δ</th><th>Valor conv. · API / MCC / Δ</th></tr></thead><tbody>${rows}</tbody></table></div>
       ${renderLoadMoreRows(report, 'daily-comparison', comparison.rows.length, shown)}
      <p class="google-ads-compare-footnote">Linhas em vermelho têm diferença numérica; as demais categorias indicam pareamento incompleto ou valores não comparáveis, não uma diferença. Dados diários MCC misturados com a planilha são excluídos. Custo e valor de conversão só são comparados quando as moedas coincidem; o Diário histórico está em BRL e o snapshot MCC usa a moeda original. Linha ausente não é considerada zero.</p>
    </section>`;
  }

  function renderDailyReport(report) {
    const shown = renderedRowCount(report, 'daily', report.rows.length);
    const rows = report.rows.slice(0, shown).map(row => `<tr>
      <td>${escapeHtml(row.date)}</td>
      <td><strong>${escapeHtml(row.campaignName)}</strong><small>${escapeHtml(row.campaignId)}</small></td>
      <td>${escapeHtml(campaignStatus(row.campaignStatus))}</td>
      <td>${integer(row.impressions)}</td><td>${integer(row.clicks)}</td><td>${percentRatio(row.ctr)}</td>
      <td>${money(row.averageCpcMicros, report.currencyCode)}</td><td>${money(row.costMicros, report.currencyCode)}</td>
      <td>${Number(row.conversions || 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}</td>
      <td>${money(row.conversionsValue * 1_000_000, report.currencyCode)}</td>
      <td>${impressionShare(row.searchImpressionShare)}</td><td>${impressionShare(row.searchTopImpressionShare)}</td><td>${impressionShare(row.searchAbsoluteTopImpressionShare)}</td>
    </tr>`).join('');
    const generated = report.generatedAtUtc ? new Date(report.generatedAtUtc) : null;
    const generatedLabel = generated && !Number.isNaN(generated.getTime())
      ? generated.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })
      : '—';
    return `<section class="google-ads-account-result">
      <h3>${escapeHtml(report.accountName || `Conta ${report.customerId}`)} <small>${escapeHtml(report.currencyCode)} · ${escapeHtml(report.customerId)}</small></h3>
      <div class="google-ads-report-meta">Prévia diária · <strong>${report.rows.length.toLocaleString('pt-BR')} linha(s)</strong> · Período: <strong>${escapeHtml(report.dateFrom)} a ${escapeHtml(report.dateTo)}</strong> · Fuso: <strong>${escapeHtml(report.timeZone || 'da conta Google Ads')}</strong> · Consulta: <strong>${escapeHtml(generatedLabel)} (São Paulo)</strong></div>
      ${dailySummaryCards(report)}
      ${renderConfiguration(report)}
      ${report.shareMetricsAvailable ? '<p class="google-ads-share-note">*Parcelas abaixo de 10% podem ser truncadas pela API e são exibidas como “&lt;10%”.</p>' : '<p class="google-ads-share-note">A API não retornou parcelas de impressão por dia para esta consulta; as métricas principais foram carregadas.</p>'}
      <p class="google-ads-share-note">O status nesta prévia é o estado atual retornado pela API, não um histórico diário. A captura operacional preserva a fotografia de status/orçamento/qualificação feita no próprio D0.</p>
       <div class="google-ads-table-wrap"><table class="google-ads-table google-ads-daily-table"><thead><tr><th>Data</th><th>Campanha</th><th>Status atual na consulta</th><th>Impressões</th><th>Cliques</th><th>CTR</th><th>CPC médio</th><th>Custo</th><th>Conversões</th><th>Valor conv.</th><th>Parc. pesquisa</th><th>Parc. topo</th><th>Parc. topo abs.</th></tr></thead><tbody>${rows || '<tr><td colspan="13" class="google-ads-no-rows">A API não retornou linhas diárias neste período. Isso não confirma, por si só, que todos os dias tiveram zero.</td></tr>'}</tbody></table></div>
       ${renderLoadMoreRows(report, 'daily', report.rows.length, shown)}
      ${renderDailyComparison(report)}</section>`;
  }

  function renderConfiguration(report) {
    if (!report.configuration) return '';
    const campaigns = report.configuration.campaigns;
    const shownCampaigns = renderedRowCount(report, 'configuration', campaigns.length);
    const configRows = campaigns.slice(0, shownCampaigns).map(row => `<tr><td><strong>${escapeHtml(row.campaignName)}</strong><small>${escapeHtml(row.campaignId)}</small></td><td>${escapeHtml(campaignStatus(row.campaignStatus))}</td><td>${escapeHtml(googleAdsQualification(row) || 'Não informada')}<small class="google-ads-config-reasons">${escapeHtml(row.primaryStatusReasons.map(googleAdsStatusReason).join(' · '))}</small></td><td>${escapeHtml(googleAdsBudget(row, report.currencyCode) || 'Não informado')}</td><td>${escapeHtml(googleAdsStrategy(row) || 'Não informada')}</td><td>${row.targetCpaResolution === 'unresolved_portfolio' ? 'Portfólio não resolvido' : row.targetCpaMicros == null ? (row.targetCpaResolution === 'not_set' ? 'Sem CPA definido' : 'Não disponível') : money(row.targetCpaMicros, report.currencyCode)}</td><td>${row.mappingStatus === 'mapped' ? 'Vinculada' : row.mappingStatus ? 'Sem vínculo seguro' : 'Aguardando normalização'}<small class="google-ads-config-reasons">${escapeHtml(googleAdsConfigurationIssues(row).join(' · '))}</small></td></tr>`).join('');
    const sales = (report.billingPreview || []).filter(sale => sale.active !== false);
    const shownSales = renderedRowCount(report, 'billing-preview', sales.length);
    const saleRows = sales.slice(0, shownSales).map(sale => `<tr><td>${escapeHtml(sale.sale_date)}</td><td>${escapeHtml(sale.product)}</td><td>${Number(sale.conversion_count).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}</td><td>${moneyAmount(sale.value_brl, 'BRL')}</td><td>${moneyAmount(sale.value_usd, 'USD')}</td><td>${sale.source_period === 'd1' ? 'API D−1 · atualizável' : 'Provisório · API D0'}</td></tr>`).join('');
    return `<details class="google-ads-comparison"><summary>Configuração atual · ${campaigns.length} campanha(s)</summary><p>Orçamento é o limite configurado; custo é o gasto realizado. Orçamentos compartilhados aparecem identificados e não são somados como receita. A qualificação mantém os motivos informados pelo Google.</p><div class="google-ads-table-wrap"><table class="google-ads-table"><thead><tr><th>Campanha</th><th>Status</th><th>Qualificação e motivos</th><th>Orçamento</th><th>Estratégia</th><th>CPA desejado</th><th>Vínculo na base</th></tr></thead><tbody>${configRows}</tbody></table></div>${renderLoadMoreRows(report, 'configuration', campaigns.length, shownCampaigns)}</details>
      <details class="google-ads-comparison"><summary>Prévia dos agregados para Faturamento · ${sales.length} registro(s)</summary><p>Uma linha por campanha/data, descontando os lançamentos manuais já vinculados. Valor de conversão mantém a moeda original e não confirma recebimento. Dias anteriores só são revisados quando incluídos na janela selecionada. Zeros completos só desativam agregados anteriores, sem criar vendas zeradas.</p><div class="google-ads-table-wrap"><table class="google-ads-table"><thead><tr><th>Data</th><th>Campanha</th><th>Conversões residuais</th><th>Valor R$</th><th>Valor US$</th><th>Situação</th></tr></thead><tbody>${saleRows || '<tr><td colspan="6" class="google-ads-no-rows">Nenhuma conversão residual com vínculo seguro para alimentar o Faturamento.</td></tr>'}</tbody></table></div>${renderLoadMoreRows(report, 'billing-preview', sales.length, shownSales)}</details>`;
  }

  function renderAggregateReport(report) {
    const summary = report.summary;
    const kpis = [
      ['Impressões', integer(summary.impressions)],
      ['Cliques', integer(summary.clicks)],
      ['CTR', percentRatio(summary.ctr)],
      ['CPC médio', money(summary.averageCpcMicros, report.currencyCode)],
      ['Custo', money(summary.costMicros, report.currencyCode)],
      ['Conversões', Number(summary.conversions || 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 })],
      ['CPA', money(summary.costPerConversionMicros, report.currencyCode)],
      ['Valor conv.', money(summary.conversionsValue * 1_000_000, report.currencyCode)],
    ];
    const shown = renderedRowCount(report, 'aggregate', report.rows.length);
    const rows = report.rows.slice(0, shown).map(row => `<tr>
      <td><strong>${escapeHtml(row.campaignName)}</strong><small>${escapeHtml(row.campaignId)}</small></td>
      <td>${escapeHtml(campaignStatus(row.campaignStatus))}</td>
      <td>${escapeHtml(channelType(row.channelType))}</td>
      <td>${integer(row.impressions)}</td><td>${integer(row.clicks)}</td><td>${percentRatio(row.ctr)}</td>
      <td>${money(row.averageCpcMicros, report.currencyCode)}</td><td>${money(row.costMicros, report.currencyCode)}</td>
      <td>${Number(row.conversions || 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}</td>
      <td>${money(row.costPerConversionMicros, report.currencyCode)}</td><td>${money(row.conversionsValue * 1_000_000, report.currencyCode)}</td>
      <td>${impressionShare(row.searchImpressionShare)}</td><td>${impressionShare(row.searchTopImpressionShare)}</td><td>${impressionShare(row.searchAbsoluteTopImpressionShare)}</td>
    </tr>`).join('');
    const generated = report.generatedAtUtc ? new Date(report.generatedAtUtc) : null;
    const generatedLabel = generated && !Number.isNaN(generated.getTime())
      ? generated.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })
      : '—';
    return `<section class="google-ads-account-result">
      <h3>${escapeHtml(report.accountName || `Conta ${report.customerId}`)} <small>${escapeHtml(report.currencyCode)} · ${escapeHtml(report.customerId)}</small></h3>
      <div class="google-ads-report-meta">Período: <strong>${escapeHtml(report.dateFrom)} a ${escapeHtml(report.dateTo)}</strong> · Fuso: <strong>${escapeHtml(report.timeZone || 'da conta Google Ads')}</strong> · Consulta: <strong>${escapeHtml(generatedLabel)} (São Paulo)</strong></div>
      <div class="google-ads-kpis">${kpis.map(([label, value]) => `<div class="google-ads-kpi"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`).join('')}</div>
      ${report.shareMetricsAvailable ? '<p class="google-ads-share-note">*Parcelas abaixo de 10% podem ser truncadas pela API e são exibidas como “&lt;10%”.</p>' : '<p class="google-ads-share-note">A Google Ads API não retornou as métricas de parcela de impressão para esta consulta; as demais métricas foram carregadas.</p>'}
      <div class="google-ads-table-wrap"><table class="google-ads-table"><thead><tr><th>Campanha</th><th>Status</th><th>Tipo</th><th>Impressões</th><th>Cliques</th><th>CTR</th><th>CPC médio</th><th>Custo</th><th>Conversões</th><th>CPA</th><th>Valor conv.</th><th>Parc. pesquisa</th><th>Parc. topo</th><th>Parc. topo abs.</th></tr></thead><tbody>${rows || '<tr><td colspan="14" class="google-ads-no-rows">Nenhuma campanha com dados no período selecionado.</td></tr>'}</tbody></table></div>${renderLoadMoreRows(report, 'aggregate', report.rows.length, shown)}</section>`;
  }

  function renderFailures(failures) {
    if (!failures.length) return '';
    return `<div class="google-ads-account-failures"><strong>Contas que falharam nesta consulta:</strong><ul>${failures.map(item => `<li>${escapeHtml(item.accountName)}: ${escapeHtml(item.message)}</li>`).join('')}</ul></div>`;
  }

  function d0ChangeText(change, report) {
    const format = value => {
      if (change.kind === 'integer') return integer(value);
      if (change.kind === 'decimal') return Number(value).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
      if (change.kind === 'money-micros') return moneyAmount(Number(value) / 1_000_000, report.currencyCode);
      if (change.kind === 'money') return moneyAmount(Number(value), report.currencyCode);
      if (change.kind === 'status') return campaignStatus(value);
      return String(value ?? '—');
    };
    const before = format(change.before);
    const after = format(change.after);
    if (change.kind === 'text' || change.kind === 'status') return `${change.label}: ${before} → ${after}`;
    const delta = change.kind === 'money-micros'
      ? moneyAmount(Math.abs(change.delta) / 1_000_000, report.currencyCode)
      : change.kind === 'money'
        ? moneyAmount(Math.abs(change.delta), report.currencyCode)
        : format(Math.abs(change.delta));
    const sign = change.delta > 0 ? '+' : change.delta < 0 ? '−' : '';
    return `${change.label}: ${before} → ${after} (${sign}${delta})`;
  }

  function d0MetricValue(metricKey, value, currencyCode) {
    if (value == null) return '—';
    return metricKey === 'costMicros'
      ? moneyAmount(Number(value) / 1_000_000, currencyCode)
      : integer(value);
  }

  function renderD0MetricCell(row, metricKey, account) {
    if (row.kind === 'changed') {
      const change = row.changes.find(item => item.key === metricKey);
      if (change) {
        const delta = metricKey === 'costMicros'
          ? moneyAmount(Math.abs(change.delta) / 1_000_000, account.currencyCode)
          : integer(Math.abs(change.delta));
        const direction = change.delta > 0 ? 'increase' : 'decrease';
        const signedDelta = `${change.delta > 0 ? '+' : '−'}${delta}`;
        const before = d0MetricValue(metricKey, change.before, account.baselineCurrencyCode || account.currencyCode);
        const after = d0MetricValue(metricKey, change.after, account.currencyCode);
        return `<div class="google-ads-d0-metric"><strong class="${direction}">${escapeHtml(signedDelta)}</strong><small>${escapeHtml(before)} → ${escapeHtml(after)}</small></div>`;
      }
      if (metricKey === 'costMicros' && account.baselineStatus === 'available' && !account.currencyMatches) {
        const reason = account.baselineCurrencyCode ? 'Moeda divergente' : 'Moeda anterior ausente';
        const pair = account.baselineCurrencyCode ? `${account.baselineCurrencyCode} → ${account.currencyCode}` : account.currencyCode;
        return `<div class="google-ads-d0-metric unavailable"><strong>${escapeHtml(reason)}</strong><small>${escapeHtml(pair)}</small></div>`;
      }
      return '<span class="google-ads-d0-dash">—</span>';
    }
    if (row.kind === 'current_only') {
      const current = d0MetricValue(metricKey, row.current?.[metricKey], account.currencyCode);
      return `<div class="google-ads-d0-metric context"><strong>Sem base</strong><small>Atual: ${escapeHtml(current)}</small></div>`;
    }
    const previousCurrency = account.baselineCurrencyCode || account.currencyCode;
    const previous = d0MetricValue(metricKey, row.previous?.[metricKey], previousCurrency);
    return `<div class="google-ads-d0-metric context"><strong>Sem leitura atual</strong><small>Anterior: ${escapeHtml(previous)}</small></div>`;
  }

  function renderD0OtherChanges(row, account) {
    if (row.kind === 'changed') {
      const changes = row.changes.filter(change => !['impressions', 'clicks', 'costMicros'].includes(change.key));
      return changes.length
        ? `<div class="google-ads-d0-other-changes">${changes.map(change => `<span>${escapeHtml(d0ChangeText(change, account))}</span>`).join('')}</div>`
        : '<span class="google-ads-d0-dash">—</span>';
    }
    if (row.kind === 'current_only') {
      return `<span class="google-ads-d0-context-note">${row.current?.inferredZero === true ? 'Zero confirmado pela consulta completa e inventário atual.' : 'Campanha sem linha na captura anterior; valor atual não é delta.'}</span>`;
    }
    return '<span class="google-ads-d0-context-note">Sem linha na consulta atual; ausência não confirma zero.</span>';
  }

  function renderD0Comparison() {
    const comparison = state.d0Comparison;
    d0ComparisonArea.hidden = !comparison;
    if (!comparison) {
      d0ComparisonArea.innerHTML = '';
      return;
    }
    if (comparison.pending) {
      d0ComparisonArea.innerHTML = `<div class="google-ads-d0-progress">Consultando D0 ${comparison.activeCampaignsOnly ? 'somente para campanhas ENABLED' : 'para todas as campanhas'}: ${integer(comparison.progress.completed)} de ${integer(comparison.progress.total)} conta(s). Esta etapa prepara a prévia; a base só muda ao clicar em Atualizar base.</div>`;
      return;
    }

    const accounts = comparison.accounts || [];
    const allRows = accounts.flatMap(account => account.changes.map(row => ({ account, row })));
    const changedRows = allRows.filter(item => item.row.kind === 'changed');
    const currentOnlyRows = allRows.filter(item => item.row.kind === 'current_only');
    const previousOnlyRows = allRows.filter(item => item.row.kind === 'previous_only');
    const noBaseline = accounts.filter(account => account.baselineStatus === 'missing');
    const timezoneMismatch = accounts.filter(account => account.baselineStatus === 'timezone_mismatch');
    const currencyMismatch = accounts.filter(account => account.baselineStatus === 'available' && account.baselineCurrencyCode && !account.currencyMatches);
    const currencyUnknown = accounts.filter(account => account.baselineStatus === 'available' && !account.baselineCurrencyCode);
    const activeOnlyBaseline = accounts.filter(account => account.baselineStatus === 'available' && account.baselineCampaignStatusFilter === 'ENABLED');
    const unchangedRows = accounts.reduce((sum, account) => sum + account.unchangedRows, 0);
    const baselineIncomplete = accounts.filter(account => account.baselineStatus === 'available' && !account.baselineComplete);
    const scopeLabel = comparison.activeCampaignsOnly ? 'somente campanhas ENABLED atuais' : 'todas as campanhas';
    const summary = [
      ['difference', 'Campanhas com diferença', changedRows.length],
      ['partial', 'Sem linha anterior', currentOnlyRows.length],
      ['partial', 'Sem linha na consulta atual', previousOnlyRows.length],
      ['', 'Sem diferença nas métricas comparáveis', unchangedRows],
      ['partial', 'Contas sem captura D0 anterior', noBaseline.length],
    ].filter(([, , count]) => count > 0).map(([kind, label, count]) => `<span class="google-ads-compare-count ${kind}">${escapeHtml(label)}: ${integer(count)}</span>`).join('')
      || '<span class="google-ads-compare-count">Nenhuma campanha retornada</span>';
    const visibleRows = [...changedRows, ...currentOnlyRows, ...previousOnlyRows]
      .sort((left, right) => String(left.account.accountName).localeCompare(String(right.account.accountName), 'pt-BR')
        || String(left.row.campaignName).localeCompare(String(right.row.campaignName), 'pt-BR'));
    const limit = state.d0ComparisonPageLimit;
    const shownRows = visibleRows.slice(0, limit).map(({ account, row }) => {
      const rowStatus = row.kind === 'current_only' ? 'Sem linha anterior'
        : row.kind === 'previous_only' ? 'Sem linha na consulta atual'
          : 'Diferença';
      const zeroConfirmed = row.current?.inferredZero === true;
      const managerCustomerId = String(account.managerCustomerId || '');
      const manager = (state.accounts?.managers || []).find(item => String(item.customerId || '') === managerCustomerId);
      const managerName = managerCustomerId ? (String(account.managerName || manager?.name || '').trim() || `MCC ${managerCustomerId}`) : 'Acesso direto';
      return `<tr class="google-ads-d0-row ${row.kind}"><td class="google-ads-d0-campaign"><strong>${escapeHtml(row.campaignName)}</strong><small>ID Google Ads ${escapeHtml(row.campaignId)}</small><span class="google-ads-compare-status ${row.kind === 'changed' ? 'difference' : 'partial'}">${escapeHtml(rowStatus)}${zeroConfirmed ? ' · zero confirmado' : ''}</span></td><td class="google-ads-d0-manager"><strong>${escapeHtml(managerName)}</strong><small>${escapeHtml(managerCustomerId || 'Conta cliente direta')}</small></td><td class="google-ads-d0-account"><strong>${escapeHtml(account.accountName)}</strong><small>${escapeHtml(account.customerId)} · ${escapeHtml(account.date)}</small></td><td class="num">${renderD0MetricCell(row, 'impressions', account)}</td><td class="num">${renderD0MetricCell(row, 'clicks', account)}</td><td class="num">${renderD0MetricCell(row, 'costMicros', account)}</td><td class="google-ads-d0-other-cell">${renderD0OtherChanges(row, account)}</td></tr>`;
    }).join('');
    const shownCount = Math.min(visibleRows.length, limit);
    const loadMore = shownCount < visibleRows.length
      ? `<div class="google-ads-load-more-wrap"><button class="btn google-ads-load-more" type="button" data-google-ads-d0-load-more>Carregar mais ${Math.min(GOOGLE_ADS_RENDER_PAGE_SIZE, visibleRows.length - shownCount)} · ${integer(shownCount)} de ${integer(visibleRows.length)}</button></div>`
      : '';
    const notices = [
      noBaseline.length ? `<p class="google-ads-d0-note">Sem captura anterior para D0 em: ${noBaseline.map(item => `${escapeHtml(item.accountName)} (${escapeHtml(item.date)})`).join('; ')}. A gravação desta prévia cria a primeira referência.</p>` : '',
      timezoneMismatch.length ? `<p class="google-ads-d0-note">Fuso diferente da captura anterior; comparação recusada em: ${timezoneMismatch.map(item => escapeHtml(item.accountName)).join(', ')}.</p>` : '',
      currencyMismatch.length ? `<p class="google-ads-d0-note">A moeda mudou em: ${currencyMismatch.map(item => `${escapeHtml(item.accountName)} (${escapeHtml(item.baselineCurrencyCode)} → ${escapeHtml(item.currencyCode)})`).join(', ')}. Impressões, cliques e conversões ainda são comparados; custo e valor de conversão não são subtraídos.</p>` : '',
      currencyUnknown.length ? `<p class="google-ads-d0-note">Moeda ausente na captura anterior em: ${currencyUnknown.map(item => escapeHtml(item.accountName)).join(', ')}. Custo e valor de conversão não são comparados nessas contas.</p>` : '',
      activeOnlyBaseline.length ? `<p class="google-ads-d0-note">A captura anterior foi somente de campanhas ENABLED em: ${activeOnlyBaseline.map(item => escapeHtml(item.accountName)).join(', ')}. Uma campanha sem linha anterior pode estar fora daquele escopo.</p>` : '',
      baselineIncomplete.length ? `<p class="google-ads-d0-note">A captura anterior não confirmou cobertura completa em: ${baselineIncomplete.map(item => escapeHtml(item.accountName)).join(', ')}. Ausências nessa referência podem ser parciais.</p>` : '',
      comparison.directoryWarningCount ? `<p class="google-ads-d0-note">O diretório tem ${integer(comparison.directoryWarningCount)} aviso(s); a consulta cobre as contas acessíveis listadas no cache.</p>` : '',
      comparison.failures?.length ? renderFailures(comparison.failures) : '',
      comparison.error ? `<div class="google-ads-account-failures">${escapeHtml(comparison.error)}</div>` : '',
    ].filter(Boolean).join('');
    const referenceRows = accounts.filter(account => account.baselineCapturedAtUtc).map(account => `<li><strong>${escapeHtml(account.accountName)}</strong> · ${escapeHtml(account.date)} · captura anterior ${escapeHtml(directoryDateLabel(account.baselineCapturedAtUtc))} (São Paulo)${account.baselineCampaignStatusFilter === 'ENABLED' ? ' · somente campanhas ativas' : ''}</li>`).join('');
    const emptyMessage = noBaseline.length === accounts.length && accounts.length
      ? 'Ainda não há capturas D0 salvas para comparar. Atualize a base para criar a primeira referência.'
      : 'Nenhuma diferença comparável foi encontrada nas contas com uma captura anterior compatível.';
    d0ComparisonArea.innerHTML = `<div class="google-ads-d0-panel"><h4>Resultado da prévia D0 <small>· ${escapeHtml(scopeLabel)}</small></h4><div class="google-ads-compare-summary">${summary}</div>${notices}${referenceRows ? `<details class="google-ads-d0-references"><summary>Horários das capturas anteriores usadas</summary><ul>${referenceRows}</ul></details>` : ''}${visibleRows.length ? `<div class="google-ads-table-wrap"><table class="google-ads-table google-ads-d0-table"><thead><tr><th>Campanha / produto</th><th>MCC</th><th>Conta / data</th><th class="num">Δ Impressões</th><th class="num">Δ Cliques</th><th class="num">Δ Custo</th><th>Outras alterações</th></tr></thead><tbody>${shownRows}</tbody></table></div>${loadMore}` : `<div class="google-ads-no-rows">${escapeHtml(emptyMessage)}</div>`}<p class="google-ads-d0-footnote">A tabela mostra a prévia da captura que será gravada. Uma falha ou aviso no diretório impede a gravação do lote completo. A captura salva contém todas as campanhas consultadas, mesmo quando a comparação está filtrada para ENABLED.</p></div>`;
  }

  function renderReport() {
    if (state.reportPending) {
      reportArea.innerHTML = '<div class="google-ads-empty google-ads-report-loading">Consulta em andamento. O resumo e as tabelas serão exibidos quando todas as contas terminarem.</div>';
      return;
    }
    const dailyReports = Array.isArray(state.dailyReport) ? state.dailyReport : null;
    const reports = Array.isArray(state.report) ? state.report : null;
    const normalizedPreview = state.dailyMode === 'normalized-preview' || state.dailyMode === 'normalized-preview-saved';
    const summaryNote = normalizedPreview
      ? ''
      : '<p class="google-ads-render-note">Os resumos consideram todos os dados consultados. Cada tabela começa com até 20 linhas; use “Carregar mais” para abrir o restante.</p>';
    if (dailyReports) {
      const content = normalizedPreview
        ? (dailyReports.length ? renderNormalizedPreview(dailyReports) : '<div class="google-ads-empty">Nenhuma conta selecionada retornou uma prévia diária.</div>')
        : (dailyReports.length ? `<div class="google-ads-account-results">${dailyReports.map(renderDailyReport).join('')}</div>` : '<div class="google-ads-empty">Nenhuma conta selecionada retornou uma prévia diária.</div>');
      reportArea.innerHTML = `${summaryNote}${renderFailures(state.dailyFailures)}${content}`;
      return;
    }
    if (reports) {
      reportArea.innerHTML = `${summaryNote}${renderFailures(state.reportFailures)}${reports.length ? `<div class="google-ads-account-results">${reports.map(renderAggregateReport).join('')}</div>` : '<div class="google-ads-empty">Nenhuma conta selecionada retornou um relatório.</div>'}`;
      return;
    }
    reportArea.innerHTML = '<div class="google-ads-empty">Escolha uma consulta para as contas selecionadas ou use <strong>Alimentar todas as contas</strong> para atualizar as MCCs conectadas em lote.</div>';
  }

  function renderSearchTermsResults() {
    const markup = renderGoogleAdsSearchTermsResults({
      reports: state.searchTermsReports || [],
      failures: state.searchTermsFailures,
      pending: state.searchTermsPending,
      progress: state.searchTermsProgress,
      dateFrom: state.searchTermsDateFrom || dateFromInput.value,
      dateTo: state.searchTermsDateTo || dateToInput.value,
      visibleCount: state.searchTermsVisibleCount,
      pageSize: GOOGLE_ADS_SEARCH_TERMS_PAGE_SIZE,
    });
    searchTermsArea.hidden = false;
    searchTermsArea.innerHTML = markup;
  }

  const historyFieldLabels = { impressions: 'Impressões no dia', clicks: 'Cliques no dia', costMicros: 'Custo', conversions: 'Conversões', conversionsValue: 'Valor de conversão', campaignName: 'Nome da campanha', campaignStatus: 'Status', primaryStatus: 'Qualificação', primaryStatusReasons: 'Motivo', biddingStrategyType: 'Estratégia', targetCpaMicros: 'CPA desejado', targetCpaResolution: 'Resolução do CPA', budgetPeriod: 'Período do orçamento', budgetAmountMicros: 'Orçamento diário', budgetTotalAmountMicros: 'Orçamento total', budgetShared: 'Orçamento compartilhado' };

  function captureHistoryValue(key, value, currencyCode) {
    if (value == null || value === '') return 'Sem registro';
    if (key === 'costMicros' || key === 'targetCpaMicros' || key === 'budgetAmountMicros' || key === 'budgetTotalAmountMicros') return money(value, currencyCode);
    if (key === 'campaignStatus') return campaignStatus(value);
    if (key === 'primaryStatus') return googleAdsQualification({ primaryStatus: value, primaryStatusReasons: [] }) || value;
    if (key === 'biddingStrategyType') return googleAdsStrategy({ biddingStrategyType: value }) || value;
    if (key === 'primaryStatusReasons') return Array.isArray(value) && value.length ? value.map(item => googleAdsStatusReason(item)).join(' · ') : 'Sem motivo registrado';
    if (typeof value === 'boolean') return value ? 'Sim' : 'Não';
    if (Array.isArray(value)) return value.length ? value.join(' · ') : 'Sem registro';
    if (typeof value === 'number') return value.toLocaleString('pt-BR', { maximumFractionDigits: 4 });
    return String(value);
  }

  function captureHistoryDelta(field, currencyCode) {
    if (field.before == null || field.after == null || typeof field.before !== 'number' || typeof field.after !== 'number') return '';
    const delta = field.after - field.before;
    if (delta === 0) return '';
    if (['costMicros', 'targetCpaMicros', 'budgetAmountMicros', 'budgetTotalAmountMicros'].includes(field.key)) {
      const amount = moneyAmount(Math.abs(delta) / 1_000_000, currencyCode);
      return `${delta > 0 ? '+' : '−'}${amount}`;
    }
    return `${delta > 0 ? '+' : '−'}${Math.abs(delta).toLocaleString('pt-BR', { maximumFractionDigits: 4 })}`;
  }

  function captureHistorySnapshot(record) {
    if (!record?.id || record.status === 'failed') return null;
    return (Array.isArray(state.captureSnapshots) ? state.captureSnapshots : []).find(snapshot =>
      String(snapshot?.runId || snapshot?.id || '') === String(record.id) && snapshot?.periodType === record.periodType) || null;
  }

  function captureHistorySnapshotTotals(record) {
    const snapshot = captureHistorySnapshot(record);
    return snapshot ? globalThis.CampaignDatabase?.googleAdsCaptureSnapshotTotals?.(snapshot, getApiCapturesSnapshot()) || null : null;
  }

  function captureHistorySnapshotClickDetails(record) {
    return globalThis.CampaignDatabase?.googleAdsCaptureHistoryClickDetails?.(record, state.captureSnapshots, getApiCapturesSnapshot()) || null;
  }
  function captureHistoryAutomaticPauseForChange(change, record) {
    return findGoogleAdsAutomaticPauseForChange(change, record, state.captureHistory);
  }

  function captureHistoryObservedPauseForChange(change, record) {
    return findGoogleAdsObservedPauseForChange(change, record, state.captureHistory);
  }

  function captureHistoryCanRecordObservedPause(change, record) {
    const fields = Array.isArray(change?.fields) ? change.fields : [];
    const status = fields.find(field => field?.key === 'campaignStatus' || field?.key === 'primaryStatus');
    const interval = googleAdsObservedPauseIntervalForChange(change, record);
    return !captureHistoryAutomaticPauseForChange(change, record)
      && !captureHistoryObservedPauseForChange(change, record)
      && Boolean(interval && change?.campaignInternalId && status
        && String(status.before || '').toUpperCase() !== 'PAUSED'
        && String(status.after || '').toUpperCase() === 'PAUSED');
  }

  function renderCaptureHistoryAutomaticPauseDetail(change, record) {
    if (record.eventType === 'manual_pause') {
      return `<small class="google-ads-history-auto-pause"><strong>Pausa manual confirmada</strong> · ${escapeHtml(captureHistoryTimestamp(record.completedAtUtc))} · Registro criado pela ação da interface do Hub.</small>`;
    }
    const match = captureHistoryAutomaticPauseForChange(change, record);
    if (!match) {
      const observed = captureHistoryObservedPauseForChange(change, record);
      if (observed) return `<small class="google-ads-history-auto-pause is-observed"><strong>Pausa relatada · transição observada entre snapshots</strong> · ${escapeHtml(captureHistoryTimestamp(observed.observedFromUtc))}–${escapeHtml(captureHistoryTimestamp(observed.observedToUtc))} (São Paulo). Horário exato e regra não disponíveis.</small>`;
      return captureHistoryChangeIndicatesPause(change)
        ? '<small class="google-ads-history-auto-pause is-unconfirmed">Transição para pausada observada; origem e horário exato não confirmados.</small>'
        : '';
    }
    const ruleLabels = { negative_remaining: 'Valor restante negativo', product_performance: 'Desempenho do mesmo produto', campaign_age: 'Limite de dias da campanha', campaign_zero_impressions: 'Dias sem impressões', minimum_product_performance: 'Concorrente pausada após a referência atingir os mínimos de impressões e cliques', reference_competitor: 'Concorrente mais próxima da referência por impressões', clicks_without_sale: 'Cliques acumulados sem venda' };
    const rule = String(match.pause.reason || ruleLabels[match.pause.rule] || 'Regra não registrada');
    return `<small class="google-ads-history-auto-pause"><strong>Pausa automática confirmada</strong> · ${escapeHtml(captureHistoryTimestamp(match.entry.completedAtUtc))} · Regra: ${escapeHtml(rule)}</small>`;
  }

  function renderCaptureHistoryMetricSummary(record) {
    const totals = captureHistorySnapshotTotals(record);
    const date = captureHistoryBusinessDate(totals?.date || record.dateTo || record.dateFrom);
    const summaryLabel = record.periodType === 'D-1' ? 'Fechamento D−1' : 'Snapshot D0';
    const impressionsInfo = totals?.metricCoverage?.impressions;
    const clicksInfo = totals?.metricCoverage?.clicks;
    const costInfo = totals?.metricCoverage?.cost;
    const impressionsValue = totals?.impressions ?? totals?.impressionsObserved;
    const clicksValue = totals?.clicks ?? totals?.clicksObserved;
    const coverageText = !totals ? 'Cobertura indisponível' : totals.coverage?.complete ? 'Cobertura completa · ' + integer(totals.accountCount) + ' conta(s)' : 'Cobertura parcial · veja os detalhes';
    const metricCoverageLabel = (label, info) => label + ': ' + (info ? integer(info.completeAccounts) + '/' + integer(info.totalAccounts) + ' conta(s) completa(s)' : 'indisponível');
    const coverageTitle = !totals
      ? 'Não foi possível localizar o snapshot desta execução.'
      : [metricCoverageLabel('Impressões', impressionsInfo), metricCoverageLabel('Cliques', clicksInfo), metricCoverageLabel('Custo', costInfo)].join('; ') + '. Em uma consulta completa de todas as campanhas, contas sem linhas podem ter zero confirmado pela omissão de métricas zero da API. Valores ausentes em linhas recebidas e escopos parciais continuam sem inferência.';
    const metricTitle = (label, info) => {
      if (!info) return 'Subtotal de ' + label + ' indisponível: não há linhas observadas no snapshot.';
      const status = info.complete ? (info.inferredZeroAccounts ? 'Total completo, incluindo zero confirmado pela consulta' : 'Total completo') : info.observedRows ? 'Subtotal observado; cobertura parcial' : info.inferredZeroAccounts ? 'Zero confirmado em algumas contas; cobertura total parcial' : 'Sem métrica observada; nenhum valor foi inferido';
      const inferredZeroNote = info.inferredZeroAccounts ? '; ' + integer(info.inferredZeroAccounts) + ' conta(s) sem linhas, zero inferido por consulta completa' : '';
      const scopeNote = info.scopeIncompleteAccounts ? '; ' + integer(info.scopeIncompleteAccounts) + ' conta(s) fora do escopo completo' : '';
      return status + ': ' + integer(info.completeAccounts) + '/' + integer(info.totalAccounts) + ' conta(s) completa(s); ' + integer(info.accountsWithValue) + ' conta(s) com linha observada; ' + integer(info.observedRows) + ' linha(s) com valor' + inferredZeroNote + scopeNote + (info.missingRows ? '; ' + integer(info.missingRows) + ' registro(s) sem valor' : '') + '.';
    };
    const metricMarkup = (label, value, info) => {
      const title = metricTitle(label.toLocaleLowerCase('pt-BR'), info);
      const suffix = info && !info.complete ? '*' : '';
      const displayed = value == null ? '—' : integer(value);
      return '<span title="' + escapeHtml(title) + '"><small>' + label + suffix + '</small><b>' + displayed + '</b></span>';
    };
    let cost = '—', costTitle = metricTitle('custo', costInfo);
    const costAmount = totals?.costBrl ?? totals?.costBrlObserved;
    if (costAmount != null) {
      cost = moneyAmount(costAmount, 'BRL');
      costTitle = metricTitle('custo', costInfo) + ' Custo em USD convertido pela cotação salva na captura.';
    } else if (Array.isArray(totals?.costsByCurrency) && totals.costsByCurrency.length) {
      cost = totals.costsByCurrency.map(item => escapeHtml(item.currencyCode || 'Moeda não informada') + ' ' + escapeHtml(moneyAmount(item.amount, item.currencyCode))).join(' · ');
      costTitle = metricTitle('custo', costInfo) + ' Moedas não convertidas são exibidas separadamente.';
    }
    const costSuffix = costInfo && !costInfo.complete ? '*' : '';
    const coverageClass = totals?.coverage?.complete ? 'is-complete' : 'is-partial';
    const coverageMarkup = '<span class="google-ads-history-metric-coverage ' + coverageClass + '" title="' + escapeHtml(coverageTitle) + '">' + escapeHtml(coverageText) + '</span>';
    const unavailable = totals ? '' : ' title="Snapshot não disponível para este registro"';
    return '<div class="google-ads-history-metric-summary"' + unavailable + ' aria-label="' + summaryLabel + (date ? ' de ' + escapeHtml(date) : '') + '"><strong>' + summaryLabel + (date ? ' · ' + escapeHtml(date) : '') + '</strong>' + coverageMarkup + metricMarkup('Impressões', impressionsValue, impressionsInfo) + metricMarkup('Cliques', clicksValue, clicksInfo) + '<span title="' + escapeHtml(costTitle) + '"><small>Custo' + costSuffix + '</small><b>' + cost + '</b></span></div>';
  }
  const captureHistoryFailureLabels = Object.freeze({
    google_ads_quota_exceeded: 'A Google Ads API indicou limite de cota.',
    google_ads_access_denied: 'A Google Ads API recusou o acesso.',
    google_ads_auth_failed: 'O serviço não conseguiu autenticar na Google Ads API.',
    google_ads_unavailable: 'O serviço Google Ads não respondeu ou ficou indisponível.',
    google_ads_request_rejected: 'A Google Ads API rejeitou a consulta.',
    google_ads_report_incomplete: 'A Google Ads API devolveu uma resposta incompleta.',
    google_ads_timezone_unavailable: 'Não foi possível confirmar o fuso da conta.',
    sao_paulo_day_timezone_unsupported: 'O fuso da conta não permite fechar o dia de São Paulo com precisão.',
    sao_paulo_day_report_unavailable: 'O serviço privado não oferece o relatório D−1 necessário.',
    sao_paulo_day_not_yesterday: 'A data solicitada não foi aceita pelo serviço privado.',
    sao_paulo_day_outside_window: 'A data está fora da janela de consulta do serviço privado.',
    not_authorized: 'O serviço privado recusou o token do Hub.',
    origin_not_allowed: 'O serviço privado recusou a origem do Hub.',
    api_not_configured: 'O serviço privado não está configurado.',
    credentials_missing: 'A credencial do serviço privado não está disponível.',
    server_error: 'O serviço privado retornou um erro interno.',
    invalid_payload: 'O serviço privado recusou os parâmetros enviados.',
    account_directory_invalid: 'O diretório contém uma conta com dados inválidos.',
    response_account_mismatch: 'A resposta não corresponde à conta ou MCC consultada.',
    response_incomplete: 'A resposta não confirmou o dia e a consulta completos.',
    response_scope_mismatch: 'A resposta não confirmou a consulta de todas as campanhas.',
    response_business_date_mismatch: 'A resposta não confirmou a data civil de São Paulo.',
    configuration_mismatch: 'O inventário de campanhas não corresponde ao relatório consultado.',
    report_coverage_incomplete: 'A resposta não cobriu todas as contas conectadas.',
    business_date_not_closed: 'A data D−1 ainda não estava fechada em São Paulo.',
    day_rolled_during_query: 'O dia local de uma conta mudou durante a consulta.',
    request_timeout: 'A consulta atingiu o limite de tempo.',
    client_network_error: 'O Hub não conseguiu confirmar a resposta do serviço.',
    response_validation_failed: 'A resposta recebida não passou na validação do Hub.',
    local_capture_write_failed: 'A captura validada não pôde ser salva na base local.',
    unclassified: 'A causa ainda não pôde ser classificada.',
  });

  function captureHistoryFailureLabel(record) {
    const sample = record?.failureInfo?.samples?.[0];
    if (!sample) return 'Falha · causa técnica não registrada';
    const reason = captureHistoryFailureLabels[sample.reasonCode] || captureHistoryFailureLabels.unclassified;
    const status = Number(sample.upstreamHttpStatus || sample.httpStatus);
    const errorCode = (Array.isArray(sample.googleErrorCodes) ? sample.googleErrorCodes[0] : '') || sample.googleStatus || '';
    return `${reason}${status >= 100 && status <= 599 ? ` · HTTP ${status}` : ''}${errorCode ? ` · ${errorCode}` : ''}`;
  }

  function renderCaptureHistoryFailureDetails(record) {
    const businessDate = record.periodType === 'D-1' ? captureHistoryBusinessDate(record.dateTo || record.dateFrom) : '';
    const samples = Array.isArray(record.failureInfo?.samples) ? record.failureInfo.samples.slice(0, 3) : [];
    const failureCount = Math.max(samples.length, Math.trunc(Number(record.failureInfo?.failureCount) || 0));
    const lines = samples.map(sample => {
      const account = /^\d{4}$/.test(String(sample.accountSuffix || '')) ? `Conta ••••${sample.accountSuffix}` : 'Consulta';
      const status = Number(sample.upstreamHttpStatus || sample.httpStatus);
      const errorCodes = [...new Set([...(Array.isArray(sample.googleErrorCodes) ? sample.googleErrorCodes : []), sample.googleStatus].filter(Boolean))].slice(0, 3);
      const references = [sample.diagnosticId ? `Diagnóstico ${sample.diagnosticId}` : '', sample.googleRequestId ? `Request ID ${sample.googleRequestId}` : ''].filter(Boolean);
      const technical = [status >= 100 && status <= 599 ? `HTTP ${status}` : '', ...errorCodes, ...references].filter(Boolean).join(' · ');
      const label = captureHistoryFailureLabels[sample.reasonCode] || captureHistoryFailureLabels.unclassified;
      return `<li><strong>${escapeHtml(account)}</strong>: ${escapeHtml(label)}${technical ? `<small>${escapeHtml(technical)}</small>` : ''}</li>`;
    }).join('');
    const overflow = failureCount > samples.length ? `<li>Outras contas com falha: ${integer(failureCount - samples.length)}. O histórico guarda até 3 diagnósticos por tentativa.</li>` : '';
    const reason = samples.length ? captureHistoryFailureLabel(record) : 'Este registro não contém diagnóstico técnico; ele foi criado antes da mudança de log.';
    const directoryChange = record.triggerReason === 'account_directory_change'
      ? `<p class="google-ads-history-empty">Tentativa disparada por ${integer(record.triggerAccountCount)} conta(s) nova(s) ou alterada(s); consultou ${integer(record.accountCount)} conta(s).</p>`
      : '';
    return `<div class="google-ads-history-failure-info"><p class="google-ads-history-empty google-ads-history-failure">Falha na execução automática${businessDate ? ` para os dados de ${escapeHtml(businessDate)}` : ''}. ${escapeHtml(reason)} Nenhuma métrica parcial foi aplicada à base operacional.</p>${directoryChange}${lines || overflow ? `<ul class="google-ads-history-failure-list">${lines}${overflow}</ul>` : ''}<p class="google-ads-history-failure-footnote">O histórico guarda apenas o motivo classificado, códigos e IDs de diagnóstico; não guarda a resposta bruta da API nem credenciais.</p></div>`;
  }

  const policySnapshots=new Map(),removedPolicyAds=new Set(),policyBulkSelections=new Map();let policyBulkBusy=false;
  let policyFirstObservationPromise=null;
  function loadPolicyFirstObservations(client){
    if(!policyFirstObservationPromise)policyFirstObservationPromise=client.getFirstObservations().catch(()=>{policyFirstObservationPromise=null;return null});
    return policyFirstObservationPromise;
  }
  const policyRefreshes=new Set(),policyOpenStates=new Map();
  const schedulePolicyHistoryRender = createHistoryRenderScheduler({ render: () => renderCaptureHistory(), isConnected: () => root.isConnected });
  function refreshPolicySnapshot(id){
    id=String(id||'');if(!id||policyRefreshes.has(id))return;
    policyRefreshes.add(id);
    import('./google-ads-policy-central.mjs?v=4').then(async module=>{const client=module.createPolicyCentral();const [results,reviews,firstObserved]=await Promise.all([client.getSnapshot(id),client.getReviews(),loadPolicyFirstObservations(client)]);const next={results,reviews,firstObserved},previous=policySnapshots.get(id);if(JSON.stringify(previous)!==JSON.stringify(next)){policySnapshots.set(id,next);schedulePolicyHistoryRender()}}).catch(()=>{}).finally(()=>policyRefreshes.delete(id));
  }
  function loadPolicySnapshot(id){
    if(!id||policySnapshots.has(id))return;
    policySnapshots.set(id,{loading:true});
    import('./google-ads-policy-central.mjs?v=4').then(async module=>{const client=module.createPolicyCentral();const [results,reviews,firstObserved]=await Promise.all([client.getSnapshot(String(id)),client.getReviews(),loadPolicyFirstObservations(client)]);policySnapshots.set(id,{results,reviews,firstObserved})}).catch(()=>policySnapshots.set(id,{error:true})).finally(()=>schedulePolicyHistoryRender());
  }
  function renderPolicySnapshot(id){
    const saved=policySnapshots.get(id);if(!saved){loadPolicySnapshot(id);return '<p class="google-ads-history-empty">Consultando detalhes de reprovação salvos…</p>'}if(saved.loading)return '<p class="google-ads-history-empty">Consultando detalhes de reprovação salvos…</p>';
    if(saved.error)return '<p class="google-ads-history-empty">Não foi possível carregar os detalhes de reprovação da base central.</p>';
    if(!saved.results?.length)return '';
    const entries=policyReviewRows(saved.results,saved.reviews),pending=entries.filter(row=>!row.reviewedAtUtc).length;
    const selection=policyBulkSelections.get(String(id))||new Set();policyBulkSelections.set(String(id),selection);
    const localCampaigns=getComparisonSnapshot()?.campaigns||[];
    const rows=entries.map((row,index)=>{const {item,ad,topic,reviewedAtUtc}=row,key=policyAdKey(row),removed=removedPolicyAds.has([item.customerId,ad.adGroupId,ad.adId].join(':'));const matches=localCampaigns.filter(c=>String(c.google_ads_campaign_id||'')===String(item.campaignId||'')&&String(c.conta_id||'').replace(/\D/g,'')===String(item.customerId||'').replace(/\D/g,''));const campaign=matches.length===1?matches[0]:null,status=campaign?getOverviewCampaignStatus(campaign.id):null,campaignState=status==='ativa'?'Ativa':status==='pausada'?'Pausada':'Indisponível';const label=topic.topic==='DESTINATION_NOT_WORKING'?'Destino que não funciona':topic.topic,customerId=String(item.customerId||'').replace(/\D/g,''),accountLabel=escapeHtml(customerId.slice(-4)),accountLink=/^\d{10}$/.test(customerId)&&typeof onOpenCampaignList==='function'?`<a href="#" class="google-ads-history-campaign-link" data-google-ads-open-account="${escapeHtml(customerId)}" data-account-name="${escapeHtml(item.accountName||'')}">${accountLabel}</a>`:accountLabel;return `<tr><td><input type="checkbox" data-policy-select="${index}" aria-label="Selecionar anúncio ${escapeHtml(ad.adId)}" ${selection.has(key)?'checked':''} ${!key||removed||policyBulkBusy?'disabled':''}></td><td>${escapeHtml(item.campaignName||item.campaignId)}</td><td>${accountLink}</td><td title="Status salvo no Hub; pode não refletir alteração recente no Google Ads.">${escapeHtml(campaignState)}</td><td>${escapeHtml(label)}</td><td>Grupo ${escapeHtml(ad.adGroupId)} · anúncio ${escapeHtml(ad.adId)}</td><td title="Primeira ocorrência encontrada nas consultas salvas pelo Hub; a data da reprovação no Google pode ser anterior.">${escapeHtml(saved.firstObserved?.[row.key]?captureHistoryTimestamp(saved.firstObserved[row.key]):'—')}</td><td>${escapeHtml(item.readAtUtc?captureHistoryTimestamp(item.readAtUtc):'—')}${item.status==='failed'?' · última consulta falhou':''}</td><td>${reviewedAtUtc?'Analisado':`<button type="button" class="btn google-ads-policy-review-button" data-policy-review="${index}">Marcar como analisado</button>`}</td><td><button type="button" class="btn google-ads-policy-review-button" data-policy-remove="${index}" ${removedPolicyAds.has([item.customerId,ad.adGroupId,ad.adId].join(':'))?'disabled':''}>${removedPolicyAds.has([item.customerId,ad.adGroupId,ad.adId].join(':'))?'Removido':'Remover anúncio'}</button></td></tr>`}).join('');
    const unavailable=saved.results.filter(item=>item.status==='failed'||item.status==='pending'||!(item.ads||[]).some(ad=>(ad.topics||[]).length)).map(item=>`<p>${escapeHtml(item.campaignName||item.campaignId)} · ${item.status==='failed'?'Consulta falhou':item.status==='pending'?'Consulta pendente':'Detalhe não informado pelo Google'}</p>`).join('');
    return `<details class="google-ads-policy-details" ${policyOpenStates.get(String(id))===false?'':'open'}><summary>Motivos de reprovação · ${integer(pending)} pendente(s)</summary><p class="google-ads-history-empty">Primeiro recebido no Hub considera somente o histórico salvo disponível; a reprovação no Google pode ser anterior.</p>${rows?`<div class="google-ads-policy-bulk-actions"><button type="button" class="btn" data-policy-bulk-remove ${!selectedPolicyAds(entries,selection).length||policyBulkBusy?'disabled':''}>Remover anúncios selecionados (${selectedPolicyAds(entries,selection).length})</button></div><div class="google-ads-table-wrap"><table class="google-ads-table"><thead><tr><th><input type="checkbox" data-policy-select-all aria-label="Selecionar todos os anúncios" ${entries.some(row=>policyAdKey(row)&&!removedPolicyAds.has([row.item.customerId,row.ad.adGroupId,row.ad.adId].join(':')))&&entries.filter(row=>policyAdKey(row)&&!removedPolicyAds.has([row.item.customerId,row.ad.adGroupId,row.ad.adId].join(':'))).every(row=>selection.has(policyAdKey(row)))?'checked':''} ${policyBulkBusy?'disabled':''}></th><th>Campanha</th><th>Conta</th><th>Status da campanha</th><th>Motivo</th><th>Anúncio</th><th>Primeiro recebido no Hub</th><th>Consultado em</th><th>Análise</th><th>Ação</th></tr></thead><tbody>${rows}</tbody></table></div>`:''}${unavailable}</details>`;
  }
  function renderCaptureReferenceDiagnostics(record) {
    const snapshot = captureHistorySnapshot(record);
    if (!snapshot || !Array.isArray(snapshot.accounts)) return '';
    const baselines = Array.isArray(record.comparisonBaselines) ? record.comparisonBaselines : null;
    const digits = value => String(value || '').replace(/\D/g, '');
    const rows = snapshot.accounts.map(account => {
      const customer = digits(account.customerId), manager = digits(account.managerCustomerId);
      const reference = baselines?.find(item => digits(item.customerId) === customer && digits(item.managerCustomerId) === manager);
      const name = String(account.accountName || `Conta ${customer.slice(-4) || 'não identificada'}`);
      const status = !baselines ? 'Referências não disponíveis neste histórico'
        : !reference ? 'Sem referência válida registrada para comparação'
          : `Referência: ${reference.capturedAtUtc ? captureHistoryTimestamp(reference.capturedAtUtc) + ' (São Paulo)' : 'horário indisponível'} · dados de ${reference.referenceDate || 'data indisponível'}`;
      return `<li><strong>${escapeHtml(name)} · ${escapeHtml(customer.slice(-4) || '—')}</strong> — ${escapeHtml(status)}</li>`;
    }).join('');
    return `<details class="google-ads-history-empty"><summary>Diagnóstico das referências por conta</summary><p>Referências registradas para a comparação desta captura. A existência de referência não garante que todas as campanhas ou métricas sejam comparáveis; dados não disponíveis não significam zero.</p><ul>${rows}</ul></details>`;
  }

  function renderCaptureHistoryDetails(record) {
    if (record.eventType === 'clickbank_sale_detected') {
      const saleAt = captureHistoryTimestamp(record.saleOccurredAtUtc || record.completedAtUtc);
      const detectedAt = captureHistoryTimestamp(record.completedAtUtc);
      const commission = clickBankSaleCommission(record);
      const track = [record.presellHost, record.productKey].filter(Boolean).join(' · ');
      return `<div class="google-ads-operation-history-details google-ads-sale-history-details"><p><strong>Venda detectada pelo Tracking ClickBank.</strong></p><p><strong>Data/hora da venda:</strong> ${escapeHtml(saleAt)} (São Paulo)${record.saleTimeSource === 'received' ? ' · horário de recebimento' : record.saleTimeSource === 'detected' ? ' · horário da detecção; horário da venda indisponível' : ''}</p><p><strong>Produto:</strong> ${escapeHtml(record.productName || 'Produto não identificado')}</p>${track ? `<p><strong>Track:</strong> ${escapeHtml(track)}</p>` : ''}<p><strong>Comissão registrada:</strong> ${escapeHtml(commission)}</p><p><strong>Campanha:</strong> Não atribuída · o dado disponível não confirma uma campanha específica.</p><p><strong>ID da transação:</strong> ${escapeHtml(record.transactionId || '—')}</p><p><strong>Detectada no Hub:</strong> ${escapeHtml(detectedAt)} (São Paulo)</p></div>`;
    }
    if (record.eventType === 'campaign_delivery_started') {
      const countries = Array.isArray(record.countries) ? record.countries.filter(Boolean) : [];
      const countryLabel = countries.length ? `<p><strong>Países selecionados:</strong> ${countries.map(escapeHtml).join(', ')}</p>` : '';
      const deliveryUrl = `/campaign-delivery/?delivery_id=${encodeURIComponent(record.deliveryId || '')}`;
      return `<div class="google-ads-operation-history-details"><p><strong>Produto:</strong> ${escapeHtml(record.productName || '—')}</p><p><strong>Avanço:</strong> ${escapeHtml(record.sourceActivity || 'Curadoria ClickBank')} → ${escapeHtml(record.destinationActivity || 'Criação de campanha')}</p>${countryLabel}<p>Snapshot local da entrega iniciado na Curadoria. Nenhuma métrica foi consultada ou alterada por este evento.</p><a class="google-ads-history-campaign-link" href="${escapeHtml(deliveryUrl)}">Abrir entrega</a></div>`;
    }
    if (record.eventType === 'automatic_pause_observed') {
      const change = (Array.isArray(record.changes) ? record.changes : [])[0] || {};
      return `<div class="google-ads-operation-history-details"><p><strong>Pausa relatada pelo usuário; transição observada entre snapshots.</strong></p><p>${escapeHtml(change.campaignName || 'Campanha não identificada')} · ${escapeHtml(change.managerName || change.managerCustomerId || 'MCC não identificada')} · conta ${escapeHtml(change.customerId || '—')} · ID ${escapeHtml(change.campaignId || '—')}</p><p>Último snapshot ativo: ${escapeHtml(captureHistoryTimestamp(record.observedFromUtc))} (São Paulo). Primeiro snapshot pausado: ${escapeHtml(captureHistoryTimestamp(record.observedToUtc))} (São Paulo).</p><p>Os snapshots delimitam o intervalo, mas não comprovam o horário exato nem qual regra causou a pausa. Este registro não é uma confirmação de pausa pela API.</p></div>`;
    }
    if (record.status === 'failed') return renderCaptureHistoryFailureDetails(record);
    const snapshotSummary = ['D0', 'D-1'].includes(record.periodType) ? renderCaptureHistoryMetricSummary(record) : '';
    const referenceDiagnostics = ['D0', 'D-1'].includes(record.periodType) ? renderCaptureReferenceDiagnostics(record) : '';
    const policyDetails = ['D0', 'D-1'].includes(record.periodType) ? renderPolicySnapshot(record.id) : '';
    const pageLimit = state.captureHistoryPageLimits.get(record.id) || 20;
    const changes = Array.isArray(record.changes) ? record.changes : [];
    const observedClicks = ['D0', 'D-1'].includes(record.periodType) ? observedClicksWithoutBaseline(record, captureHistorySnapshot(record)) : [];
    let clickHistory = null;
    try { clickHistory = getComparisonSnapshot(); } catch { /* A captura permanece visível mesmo sem histórico do Diário. */ }
    const observedCards = observedClicks.map((campaign, index) => {
      const name = String(campaign.campaignName || 'Campanha não identificada');
      const canOpen = Boolean(campaign.campaignInternalId && campaign.campaignName && typeof onOpenCampaignDiary === 'function');
      const firstClick = isConfirmedFirstCampaignClick(campaign, clickHistory);
      return `<article class="google-ads-history-card has-clicks"><div class="google-ads-history-card-campaign"><span class="google-ads-history-card-badge">Cliques observados</span><strong>${escapeHtml(name)}</strong><small>${escapeHtml(campaign.date || '')} · ${escapeHtml(campaign.managerName || 'MCC não identificada')} · Conta: ${escapeHtml(String(campaign.customerId || '').replace(/\D/g, '').slice(-4) || '—')}</small></div><div class="google-ads-history-card-changes"><div class="google-ads-history-field"><strong>Cliques no dia até esta captura</strong><span>${integer(campaign.clicks)}</span></div><small>${firstClick ? 'Primeiro clique da campanha, conforme o histórico confirmado até esta captura. ' : ''}Sem captura anterior válida desta conta para a mesma data e período; não é possível calcular a variação. Cliques de outros dias constam no Diário.</small></div><div class="google-ads-history-card-actions"><button class="btn google-ads-history-diary-button" type="button" data-google-ads-history-observed-diary="${index}" ${canOpen ? '' : 'disabled title="Diário indisponível: campanha sem vínculo confirmado"'} aria-label="Abrir Diário de ${escapeHtml(name)}">Abrir Diário</button></div></article>`;
    }).join('');
    const directoryChange = record.triggerReason === 'account_directory_change'
      ? `<p class="google-ads-history-empty">Execução disparada por ${integer(record.triggerAccountCount)} conta(s) nova(s) ou alterada(s); consultou ${integer(record.accountCount)} conta(s).</p>`
      : '';
    const comparisonBaselines = Array.isArray(record.comparisonBaselines) ? record.comparisonBaselines : [];
    const baselineNote = record.crossDateComparisonsSuppressed
      ? '<p class="google-ads-history-empty">Comparações com outra data foram ocultadas porque o snapshot original de referência não está mais retido para validar o mesmo dia e período.</p>'
      : comparisonBaselines.length
        ? '<p class="google-ads-history-empty">Comparação feita com captura completa anterior da mesma conta, data e período. Falhas, respostas incompletas e capturas de outras datas não são usadas como referência.</p>'
        : '';
    let campaignFinalUrls = new Map();
    try { campaignFinalUrls = googleAdsCampaignBatchFinalUrlIndex(getCampaignBatchSnapshot()); } catch { /* Histórico continua disponível mesmo sem acesso aos lotes locais. */ }
    if (!changes.length) {
      const comparableCampaignDateCount = Number(record.comparedCampaignDateCount) || 0;
      const missingBaselineCount = Number(record.captureDatesWithoutBaseline) || 0;
      const detail = comparableCampaignDateCount
        ? missingBaselineCount
          ? `Execução registrada sem diferenças nas campanhas comparáveis; ${integer(missingBaselineCount)} conta/data(s) não tinham captura anterior.`
          : 'Execução registrada sem diferenças nas campanhas comparáveis.'
        : missingBaselineCount
          ? `Sem captura válida anterior da mesma data e período para ${integer(missingBaselineCount)} conta/data(s); os totais atuais continuam no resumo acima.`
          : 'Consulta registrada sem campanhas comparáveis nesta execução.';
      return `${snapshotSummary}${directoryChange}${baselineNote}${referenceDiagnostics}${observedCards ? `<div class="google-ads-history-cards">${observedCards}</div>` : ''}<p class="google-ads-history-empty">${detail}</p><p class="google-ads-history-empty">O resumo mostra os totais observados no snapshot. A lista de diferenças não é exibida quando não há alterações comparáveis; ausência de métrica não significa zero.</p>${policyDetails}`;
    }
    const orderedChanges = changes.map((change, index) => {
      const fields = Array.isArray(change?.fields) ? change.fields : [];
      const priority = fields.some(field => field?.key === 'clicks') ? 0 : fields.some(field => field?.key === 'impressions') ? 1 : 2;
      return { change, index, priority };
    }).sort((a, b) => a.priority - b.priority || a.index - b.index);
    const rows = orderedChanges.slice(0, pageLimit).map(({change, index}) => {
      const fields = (change.fields || []).map(field => {
        const delta = captureHistoryDelta(field, change.currencyCode);
        return `<div class="google-ads-history-field"><strong>${escapeHtml(historyFieldLabels[field.key] || field.key)}</strong><span>${escapeHtml(captureHistoryValue(field.key, field.before, change.currencyCode))} <b aria-hidden="true">→</b> ${escapeHtml(captureHistoryValue(field.key, field.after, change.currencyCode))}${delta ? ` <em>(${escapeHtml(delta)})</em>` : ''}</span></div>`;
      }).join('');
      const customerId = String(change.customerId || '').replace(/\D/g, '');
      const campaignId = String(change.campaignId || '');
      const hasDayClicks = (change.fields || []).some(field => field.key === 'clicks' && Number(field.after) > 0);
      const campaignFinalUrl = campaignFinalUrls.get(`${customerId}:${campaignId}`) || centralFinalUrls.get(`${customerId}:${campaignId}`) || '';
      const cachedHosts = campaignFinalUrl ? null : historyFinalHostResult(historyFinalHostCache, change);
      const campaignFinalUrlLabel = campaignFinalUrl
        ? `<a class="google-ads-history-campaign-link" href="${escapeHtml(hubTestUrl(campaignFinalUrl))}" target="_blank" rel="noopener noreferrer" title="URL final da Pre-Sell registrada no Hub">${escapeHtml(campaignFinalUrl)}</a>`
        : cachedHosts.status === 'found'
          ? `Domínio${cachedHosts.hosts.length === 1 ? '' : 's'} de anúncio ativo: ${cachedHosts.hosts.map(escapeHtml).join(' · ')} <span title="O cache contém somente o domínio, sem caminho ou parâmetros; a consulta contempla anúncios ativos.">(URL completa indisponível)</span>`
          : cachedHosts.status === 'not_found'
            ? 'URL completa indisponível · nenhum domínio encontrado nos anúncios ativos consultados.'
            : cachedHosts.status === 'expired'
              ? 'URL completa indisponível · cache de domínios vencido.'
              : 'URL completa indisponível · cache de domínios não consultado ou indisponível.';
      const accountIdLabel = String(change.customerId || '').replace(/\D/g, '').slice(-4);
      const baselineLabel = change.baselineDate && change.baselineDate !== change.date
        ? `<small>Referência: dados de ${escapeHtml(change.baselineDate)}${change.baselineCapturedAtUtc ? ` · captura ${escapeHtml(captureHistoryTimestamp(change.baselineCapturedAtUtc))}` : ''}</small>`
        : '';
      const automaticPause = renderCaptureHistoryAutomaticPauseDetail(change, record);
      const reason = change.reason && !automaticPause ? `<small class="google-ads-history-event-reason">Motivo: ${escapeHtml(change.reason)}</small>` : '';
      const managerCustomerId = String(change.managerCustomerId || '').replace(/\D/g, '');
      const campaignName = String(change.campaignName || '').trim();
      const internalId = String(change.campaignInternalId || '').trim();
      const canOpenDiary = Boolean(internalId && campaignName && typeof onOpenCampaignDiary === 'function');
      const diaryButton = `<button class="btn google-ads-history-diary-button" type="button" data-google-ads-history-diary="${index}" ${canOpenDiary ? '' : 'disabled title="Diário indisponível: campanha sem vínculo confirmado"'} aria-label="Abrir Diário de ${escapeHtml(campaignName || 'campanha')}">Abrir Diário</button>`;
      const observedPauseButton = captureHistoryCanRecordObservedPause(change, record)
        ? `<button class="btn google-ads-history-search-terms-button google-ads-history-observed-pause-button" type="button" data-google-ads-record-observed-pause="${index}" aria-label="Registrar pausa relatada por snapshots de ${escapeHtml(campaignName)}" title="Registra no Diário e no histórico como pausa relatada; não confirma a origem na API">Registrar pausa relatada</button>`
        : '';
      const managerDisplayName = String(change.managerName || '').trim().replace(managerCustomerId, '').replace(/[\s·•:–—-]+$/, '').trim() || 'MCC não identificada';
      const accountLabel = `Conta: ${escapeHtml(accountIdLabel || '—')}${change.currencyCode ? ` · ${escapeHtml(change.currencyCode)}` : ''}`;
      const accountLink = /^\d{10}$/.test(customerId) && typeof onOpenCampaignList === 'function' ? `<a href="#" class="google-ads-history-campaign-link" data-google-ads-open-account="${escapeHtml(customerId)}" data-account-name="${escapeHtml(change.accountName || '')}">${accountLabel}</a>` : accountLabel;
      const badge = automaticPause ? 'Pausa automática' : (change.fields || []).length === 1 ? (historyFieldLabels[change.fields[0].key] || change.fields[0].key) : 'Alterações';
      return `<article class="google-ads-history-card${hasDayClicks ? ' has-clicks' : ''}"><div class="google-ads-history-card-campaign"><span class="google-ads-history-card-badge${automaticPause ? ' is-pause' : ''}">${escapeHtml(badge)}</span><strong>${escapeHtml(campaignName || 'Campanha não identificada')}</strong><small>${escapeHtml(change.date)} · ${escapeHtml(managerDisplayName)} · ${accountLink}</small>${baselineLabel}<small>${campaignFinalUrlLabel}</small></div><div class="google-ads-history-card-changes">${fields}${reason}${automaticPause}</div><div class="google-ads-history-card-actions">${diaryButton}${observedPauseButton}</div></article>`;

    }).join('');
    const more = pageLimit < changes.length ? `<div class="google-ads-load-more-wrap"><button class="btn google-ads-load-more" type="button" data-google-ads-history-more="${escapeHtml(record.id)}">Carregar mais ${integer(Math.min(20, changes.length - pageLimit))} · ${integer(pageLimit)} de ${integer(changes.length)}</button></div>` : '';
    return `${snapshotSummary}${directoryChange}${baselineNote}${referenceDiagnostics}<div class="google-ads-history-cards">${observedCards}${rows}</div>${more}<p class="google-ads-history-empty">O resumo mostra impressões, cliques e custo acumulados no snapshot (ou subtotal quando a cobertura é parcial). Sem referência, cliques observados mostram o total da captura; nas demais linhas, a seta compara com a referência e o valor entre parênteses é a variação.</p>${policyDetails}`;
  }

  let reconciledCaptureHistoryCache = null;
  const historyPerfEnabled = globalThis.HubOverviewPerformanceDiagnostics?.requested === true;
  const historyPerfSamples = [];
  let historyPerfOutput = null;
  let historyFirstWithSnapshotsMs = null;
  function renderCaptureHistory() {
    const perfStartedAt = historyPerfEnabled ? performance.now() : 0;
    const perfCacheHit = reconciledCaptureHistoryCache !== null;
    const perfStages = { clickIndicatorsMs: 0, cardsMs: 0, detailsMs: 0, domMs: 0 };
    try {
    const existingPolicy=captureHistoryArea.querySelector('.google-ads-policy-details');
    const existingId=captureHistoryArea.querySelector('[data-google-ads-history-selected-details]')?.dataset.googleAdsHistorySelectedDetails;
    if(existingPolicy&&existingId)policyOpenStates.set(String(existingId),existingPolicy.open);
    const historyStartedAt = performance.now();
    const reconciliationStartedAt = performance.now();
    const usedCache = reconciledCaptureHistoryCache !== null;
    const reconciledHistory = reconciledCaptureHistoryCache ?? (reconciledCaptureHistoryCache = globalThis.CampaignDatabase?.reconcileGoogleAdsCaptureHistoryComparisons?.(state.captureHistory, state.captureSnapshots, getApiCapturesSnapshot()) || state.captureHistory || []);
    const reconciliationMs = performance.now() - reconciliationStartedAt;
    const records = [...reconciledHistory].filter(showCaptureHistoryRecord).sort((a, b) => String(b.completedAtUtc).localeCompare(String(a.completedAtUtc)));
    const visible = records.filter(record => !hideRoutineD1Review(record, captureHistorySnapshotTotals(record)) || String(record.id) === String(state.captureHistorySelectedId || '')).slice(0, state.captureHistoryDisplayLimit);
    const currentUnreadIds = getUnreadCaptureHistoryIds();
    const unreadNotificationHistoryIds = new Set((Array.isArray(currentUnreadIds) ? currentUnreadIds : []).map(id => String(id || '')).filter(Boolean));
    const historyById = new Map((state.captureHistory || []).filter(item => item?.id).map(item => [String(item.id), item]));
    const snapshots = [...(state.captureSnapshots || [])].filter(item => {
      if (!item?.id || !item.completedAtUtc) return false;
      const run = historyById.get(String(item.runId || item.id));
      const executionMode = item.executionMode || run?.executionMode || 'automatic';
      const periodType = item.periodType || run?.periodType || 'D0';
      return executionMode === 'automatic' && (periodType === 'D0' || periodType === 'D-1');
    }).sort((a, b) => String(b.completedAtUtc).localeCompare(String(a.completedAtUtc)));
    const campaignCount = snapshots.reduce((sum, item) => sum + (Number(item.campaignCount) || 0), 0);
    const retentionDraft = String(state.captureSnapshotRetentionDraft ?? state.captureSnapshotRetentionLimit);
    const requestedRetention = Number(retentionDraft);
    const validRetentionDraft = Number.isInteger(requestedRetention) && requestedRetention >= 1 && requestedRetention <= 100;
    const retentionDirty = validRetentionDraft && requestedRetention !== state.captureSnapshotRetentionLimit;
    const snapshotSection = `<section class="google-ads-snapshot-retention" aria-labelledby="googleAdsSnapshotRetentionTitle"><div class="google-ads-history-heading"><div><h3 id="googleAdsSnapshotRetentionTitle">Snapshots automáticos D0 e D−1</h3><p>${integer(snapshots.length)} snapshot(s) completo(s) guardado(s) · ${integer(campaignCount)} linha(s) de campanha somadas · limite compartilhado: ${integer(state.captureSnapshotRetentionLimit)} leitura(s).</p></div><div class="google-ads-history-limit-control"><label for="googleAdsCaptureSnapshotRetention">Reter <input id="googleAdsCaptureSnapshotRetention" class="google-ads-history-limit" type="number" min="1" max="100" step="1" value="${escapeHtml(retentionDraft)}" inputmode="numeric" aria-label="Quantidade de snapshots automáticos D0 e D-1 a reter"> <span>snapshots (máx. 100)</span></label><button class="btn google-ads-history-limit-apply" type="button" data-google-ads-retention-apply ${state.captureSnapshotRetentionApplying || !retentionDirty ? 'disabled' : ''}>${state.captureSnapshotRetentionApplying ? 'Aplicando…' : 'Aplicar'}</button></div></div><p class="google-ads-history-empty">O limite reúne snapshots automáticos D0 e D−1. A análise da pausa automática continua usando somente D0. Cada snapshot é uma leitura salva, não uma hora fixa. Reduzir a retenção remove os mais antigos; aumentar depois não recupera os que já foram descartados.${snapshots.length ? '' : ' A primeira captura automática completa criará o primeiro snapshot.'}</p><p id="googleAdsCaptureSnapshotRetentionMessage" class="google-ads-snapshot-retention-message" role="status" aria-live="polite">${escapeHtml(state.captureSnapshotRetentionMessage)}</p></section>`;
    if (captureSnapshotRetentionArea) captureSnapshotRetentionArea.innerHTML = snapshotSection;
    const historyLimit = `<label class="google-ads-history-limit-control" for="googleAdsCaptureHistoryDisplayLimit">Exibir <input id="googleAdsCaptureHistoryDisplayLimit" class="google-ads-history-limit" type="number" min="1" max="${GOOGLE_ADS_CAPTURE_HISTORY_DISPLAY_MAX}" step="1" value="${state.captureHistoryDisplayLimit}" inputmode="numeric" aria-label="Quantidade total de atividades e capturas a exibir"> <span>registros (máx. ${GOOGLE_ADS_CAPTURE_HISTORY_DISPLAY_MAX})</span></label>`;
    const historyLimitArea = $('#googleAdsCaptureHistoryLimit');
    if (historyLimitArea) historyLimitArea.innerHTML = historyLimit;
    if (!records.length) {
      captureHistoryArea.innerHTML = '<div class="google-ads-history-empty">Ainda não há gravações registradas.</div>';
      return;
    }
    const cardsStartedAt = historyPerfEnabled ? performance.now() : 0;
    const runs = visible.map(record => {
      const failed = record.status === 'failed';
      const campaignDelivery = record.eventType === 'campaign_delivery_started';
      const deliverySourceActivity = String(record.sourceActivity || 'Curadoria ClickBank').trim();
      const deliveryDestinationActivity = String(record.destinationActivity || 'Criação de campanha').trim();
      const comparableCampaignDateCount = Number(record.comparedCampaignDateCount) || 0;
      const missingBaselineCount = Number(record.captureDatesWithoutBaseline) || 0;
      const changes = Array.isArray(record.changes) ? record.changes : [];
      const fallbackChangedCampaignCount = new Set(changes.map(change => {
        const accountKey = String(change?.customerId || change?.managerCustomerId || 'direct').trim();
        const campaignId = String(change?.campaignId || '').trim();
        const campaignInternalId = String(change?.campaignInternalId || '').trim();
        const campaignName = String(change?.campaignName || '').trim().toLowerCase();
        const campaignKey = campaignId ? `id:${campaignId}` : campaignInternalId ? `internal:${campaignInternalId}` : campaignName ? `name:${campaignName}` : '';
        return campaignKey ? `${accountKey}|${campaignKey}` : '';
      }).filter(Boolean)).size;
      const storedChangedCampaignCount = Number(record.diffRowCount);
      const changedCampaignCount = Number.isInteger(storedChangedCampaignCount) && storedChangedCampaignCount >= 0 ? storedChangedCampaignCount : fallbackChangedCampaignCount;
      const diffLabel = campaignDelivery
        ? `${deliverySourceActivity} → ${deliveryDestinationActivity}`
        : record.eventType === 'automatic_pause'
        ? 'Pausa automática confirmada · status alterado para pausada'
        : record.eventType === 'automatic_pause_observed'
        ? 'Pausa relatada · transição ativa → pausada observada entre snapshots'
        : failed
        ? captureHistoryFailureLabel(record)
        : changedCampaignCount
        ? `${integer(changedCampaignCount)} campanha(s) com diferença · ${integer(record.changedFieldCount)} campo(s)`
        : comparableCampaignDateCount
          ? missingBaselineCount ? 'Sem diferenças nas comparações disponíveis' : 'Sem diferenças'
          : missingBaselineCount ? 'Captura de referência · sem comparação anterior' : 'Consulta sem campanhas comparáveis';
      const scope = record.scope === 'ENABLED' ? ' · somente ativas' : '';
      const isSelected = state.captureHistorySelectedId === record.id;
      const isUnread = unreadNotificationHistoryIds.has(String(record.id));
      const execution = record.executionMode === 'automatic' ? ' · automática' : '';
      const periodType = record.periodType === 'D-1' ? 'D−1' : record.periodType || 'Captura API';
      const review = record.executionPass === 'reconciliation' ? ' · revisão' : '';
      const directoryChange = record.triggerReason === 'account_directory_change';
      const automaticD0 = record.executionMode === 'automatic' && record.periodType === 'D0';
      const saleEvent = record.eventType === 'clickbank_sale_detected';
      const period = saleEvent ? 'Venda realizada' : campaignDelivery ? `Entrega iniciada · ${record.productName}` : record.eventType === 'automatic_pause' ? 'Pausa automática' : record.eventType === 'automatic_pause_observed' ? 'Pausa relatada por snapshots' : record.eventType === 'manual_pause' ? 'Ação manual' : failed ? `Falha · ${periodType}${review} · automática${directoryChange ? ' · contas novas/alteradas' : ''}` : automaticD0 ? `Atualização${review}${scope}${directoryChange ? ' · contas novas/alteradas' : ''}` : `${periodType}${review}${scope}${execution}${directoryChange ? ' · contas novas/alteradas' : ''}`;
      const timestamp = captureHistoryTimestamp(saleEvent ? record.saleOccurredAtUtc || record.completedAtUtc : record.completedAtUtc);
      const businessDate = record.periodType === 'D-1' ? captureHistoryBusinessDate(record.dateTo || record.dateFrom) : '';
      const directoryChangeLabel = directoryChange ? `${integer(record.triggerAccountCount)} conta(s) nova(s)/alterada(s) · ${integer(record.accountCount)} consultada(s)` : '';
      const saleCommission = record.commissionTotal == null ? 'comissão indisponível' : clickBankSaleCommission(record);
      const cardDiffLabel = saleEvent ? `${record.productName || 'Produto não identificado'} · ${saleCommission} · campanha não atribuída` : campaignDelivery ? diffLabel : [businessDate ? `Dados de ${businessDate}` : '', directoryChangeLabel, diffLabel].filter(Boolean).join(' · ');
      const clickStartedAt = historyPerfEnabled ? performance.now() : 0;
      const snapshotClickDetails = captureHistorySnapshotClickDetails(record);
      const clickDelta = Number.isFinite(Number(snapshotClickDetails?.delta)) ? Number(snapshotClickDetails.delta) : null;
      const clickMagnitude = clickDelta == null ? 0 : Math.abs(clickDelta);
      const isCaptureRecord = !failed && !campaignDelivery && ['D0', 'D-1'].includes(record.periodType) && !['automatic_pause', 'automatic_pause_observed'].includes(record.eventType);
      const clickComparisonUnavailable = isCaptureRecord && !snapshotClickDetails;
      const observedClicks = isCaptureRecord ? observedClicksWithoutBaseline(record, captureHistorySnapshot(record)) : [];
      const observedClickCount = observedClicks.length, observedIndicatorData = observedClickIndicator(observedClicks);
      if (historyPerfEnabled) perfStages.clickIndicatorsMs += performance.now() - clickStartedAt;
      const comparisonDescription = clickDelta == null ? (clickComparisonUnavailable ? 'Variação de cliques indisponível' : '') : (clickDelta === 0 ? 'Sem variação de cliques' : (clickDelta > 0 ? '+' : '−') + integer(clickMagnitude) + ' clique' + (clickMagnitude === 1 ? '' : 's')) + ' desde a captura válida anterior' + (snapshotClickDetails.increased && snapshotClickDetails.decreased ? ' · ' + integer(snapshotClickDetails.decreased) + ' clique(s) a menos em outras campanhas' : '') + (snapshotClickDetails.partial ? ' · comparação parcial; ' + integer(snapshotClickDetails.completeAccounts) + '/' + integer(snapshotClickDetails.totalAccounts) + ' contas comparáveis' : '');
      const clickDescription = [comparisonDescription, observedClickCount ? `${integer(observedIndicatorData.total)} clique(s) acumulados em ${integer(observedClickCount)} campanha(s) sem referência anterior; não representam variação` : ''].filter(Boolean).join(' · ');
      const clickCost = isCaptureRecord ? historyClickCost(changes) : { totals: [], missing: 0 };
      const costLabel = clickCost.totals.map(item => moneyAmount(item.micros / 1_000_000, item.currency)).join(' · ');
      const costTitle = 'Variação do custo nas campanhas com novos cliques desde a captura anterior' + (clickCost.missing ? ` · valor indisponível em ${integer(clickCost.missing)} campanha(s)` : '');
      const costIndicator = costLabel ? `<span class="google-ads-history-click-cost" title="${escapeHtml(costTitle)}">${escapeHtml(costLabel)}${clickCost.missing ? '*' : ''}</span>` : '';
      const ariaLabel = `${saleEvent ? `Venda registrada de ${record.productName || 'produto não identificado'} em ${timestamp}` : campaignDelivery ? `Mostrar snapshot de entrega de ${record.productName || 'produto'} em ${timestamp}` : record.eventType === 'automatic_pause' ? `Mostrar registro de pausa automática confirmada em ${timestamp}` : record.eventType === 'automatic_pause_observed' ? `Mostrar pausa relatada por snapshots em ${timestamp}` : record.eventType === 'manual_pause' ? `Mostrar ação manual confirmada em ${timestamp}` : failed ? `Falha automática de ${periodType}${businessDate ? ` para os dados de ${businessDate}` : ''} em ${timestamp}` : `Mostrar diferenças de ${period}${businessDate ? ` para os dados de ${businessDate}` : ''} em ${timestamp}`}${clickDescription ? ` · ${clickDescription}` : ''}`;
      const clickDots = Array.from({ length: Math.min(5, clickMagnitude) }, () => '<span class="google-ads-history-click-dot"></span>').join('');
      const clickMinus = clickDelta < 0 ? '<span class="google-ads-history-click-minus">−</span>' : '';
      const clickPlus = clickMagnitude > 5 ? '<span class="google-ads-history-click-plus">+</span>' : '';
      const observedDots = Array.from({ length: observedIndicatorData.dots }, () => '<span class="google-ads-history-click-dot"></span>').join('');
      const observedIndicator = observedIndicatorData.total ? `<span class="google-ads-history-click-indicator" title="${escapeHtml(clickDescription)}" aria-hidden="true">${observedDots}${observedIndicatorData.overflow ? '<span class="google-ads-history-click-plus">+</span>' : ''}</span>` : '';
      const clickIndicator = (clickMagnitude > 0 ? `<span class="google-ads-history-click-indicator${clickDelta < 0 ? ' is-decrease' : ''}" title="${escapeHtml(clickDescription)}" aria-hidden="true">${clickMinus}${clickDots}${clickPlus}</span>` : clickComparisonUnavailable && !observedClickCount ? `<span class="google-ads-history-click-unavailable" title="${escapeHtml(clickDescription)}">Cliques indisponíveis</span>` : '') + observedIndicator;
      if(automaticD0)loadPolicySnapshot(String(record.id));
      const policy=policySnapshots.get(String(record.id)),policyCount=policy?.results?policyReviewRows(policy.results,policy.reviews).filter(row=>!row.reviewedAtUtc).length:0,policyIndicator=policyCount?`<span class="google-ads-history-policy-dot" title="${integer(policyCount)} motivo(s) de reprovação pendentes de análise" aria-label="${integer(policyCount)} motivo(s) de reprovação pendentes de análise"></span>`:'';
      const automaticPauseIndicator = record.eventType === 'automatic_pause' ? '<span class="google-ads-history-auto-pause-icon" aria-hidden="true"><svg viewBox="0 0 20 20" focusable="false"><rect x="4" y="2.5" width="4.5" height="15" rx="2.25"></rect><rect x="11.5" y="2.5" width="4.5" height="15" rx="2.25"></rect></svg></span>' : '';
      return `<button class="google-ads-history-button${failed ? ' is-failed' : ''}${saleEvent ? ' is-sale' : ''}${record.eventType === 'automatic_pause_observed' ? ' is-observed' : ''}${isUnread ? ' is-unread' : ''}${isSelected ? ' is-selected' : ''}" type="button" data-google-ads-history-select="${escapeHtml(record.id)}" aria-pressed="${isSelected}" aria-label="${escapeHtml(ariaLabel+(costLabel ? ` · ${costTitle}: ${costLabel}` : '')+(policyCount?` · ${policyCount} motivos de reprovação pendentes de análise`:''))}"><span class="google-ads-history-button-title"><strong${campaignDelivery ? ` class="google-ads-history-operation-title" title="${escapeHtml(period)}"` : ''}>${escapeHtml(period)}</strong>${automaticPauseIndicator}${clickIndicator}${policyIndicator}${costIndicator}</span><span class="google-ads-history-button-time">${escapeHtml(timestamp)}</span><span class="google-ads-history-button-diff">${escapeHtml(cardDiffLabel)}</span></button>`;
    }).join('');
    if (historyPerfEnabled) perfStages.cardsMs = performance.now() - cardsStartedAt;
    const historyColumns = Math.min(6, visible.length);
    const selectedRecord = records.find(record => String(record.id) === String(state.captureHistorySelectedId));
    if (state.captureHistorySelectedId && !selectedRecord) state.captureHistorySelectedId = null;
    const detailsStartedAt = historyPerfEnabled ? performance.now() : 0;
    const selectedDetails = selectedRecord
      ? `<div class="google-ads-history-selected" data-google-ads-history-selected-details="${escapeHtml(selectedRecord.id)}" aria-live="polite">${renderCaptureHistoryDetails(selectedRecord)}</div>`
      : '';
    if (historyPerfEnabled) perfStages.detailsMs = performance.now() - detailsStartedAt;
    const domStartedAt = historyPerfEnabled ? performance.now() : 0;
    captureHistoryArea.innerHTML = `<div class="google-ads-history-runs" style="--google-ads-history-columns:${historyColumns}">${runs}</div>${selectedDetails}`;
    if (historyPerfEnabled && snapshots.length && historyFirstWithSnapshotsMs === null) historyFirstWithSnapshotsMs = performance.now();
    if (historyPerfEnabled) perfStages.domMs = performance.now() - domStartedAt;
    globalThis.hubGoogleAdsLoadingDiagnostics = { ...(globalThis.hubGoogleAdsLoadingDiagnostics || {}), historico: { reconciliacaoMs: Math.round(reconciliationMs), montagemMs: Math.round(performance.now() - historyStartedAt), cacheUtilizado: usedCache } };
    } finally {
      if (historyPerfEnabled) {
        historyPerfSamples.push({ atMs: Math.round(performance.now()), snapshotCount: state.captureSnapshots.length, durationMs: Math.round((performance.now() - perfStartedAt) * 10) / 10, cacheHit: perfCacheHit, stagesMs: Object.fromEntries(Object.entries(perfStages).map(([key, value]) => [key, Math.round(value * 10) / 10])) });
        if (historyPerfSamples.length > 180) historyPerfSamples.shift();
        if (!historyPerfOutput) {
          const details = document.createElement('details');
          const summary = document.createElement('summary');
          summary.textContent = 'Diagnóstico temporário do histórico';
          historyPerfOutput = document.createElement('pre');
          details.append(summary, historyPerfOutput);
          root.prepend(details);
        }
        historyPerfOutput.textContent = JSON.stringify({ format: 'hub-snapshots-history-performance-v1', base: globalThis.hubGoogleAdsLoadingDiagnostics?.base || null, snapshotCampaignSync: globalThis.hubGoogleAdsLoadingDiagnostics?.snapshotCampaignSync || null, cardsRecoveryDetails: globalThis.hubGoogleAdsLoadingDiagnostics?.cardsRecoveryDetails || [], startupTimeline: globalThis.hubGoogleAdsLoadingDiagnostics?.startupTimeline || {}, renderTimeline: globalThis.hubGoogleAdsLoadingDiagnostics?.renderTimeline || [], viewTimeline: globalThis.hubGoogleAdsLoadingDiagnostics?.viewTimeline || [], firstHistoryWithSnapshotsMs: historyFirstWithSnapshotsMs === null ? null : Math.round(historyFirstWithSnapshotsMs), samples: historyPerfSamples }, null, 2);
      }
    }
  }

  function refreshCaptureHistory(base) {
    reconciledCaptureHistoryCache = null;
    const history = Array.isArray(base?.google_ads_api_change_history)
      ? base.google_ads_api_change_history
      : getApiCaptureHistorySnapshot();
    const deliveryHistory = Array.isArray(base?.google_ads_campaign_delivery_history)
      ? base.google_ads_campaign_delivery_history
      : getCampaignDeliveryHistorySnapshot();
    state.captureHistory = mergeGoogleAdsCaptureHistory(history, deliveryHistory);
    const snapshots = Array.isArray(base?.google_ads_api_capture_snapshots) ? base.google_ads_api_capture_snapshots : getApiCaptureSnapshotsSnapshot();
    state.captureSnapshots = Array.isArray(snapshots) ? snapshots : [];
    const availableIds = new Set(state.captureHistory.map(record => record?.id).filter(Boolean));
    if (state.captureHistorySelectedId && !availableIds.has(state.captureHistorySelectedId)) state.captureHistorySelectedId = null;
    renderCaptureHistory();
  }

  function openCaptureHistorySnapshot(recordId) {
    const requestedId = String(recordId || '');
    const record = state.captureHistory.find(item => String(item?.id || '') === requestedId);
    if (!record) return false;
    state.captureHistorySelectedId = String(record.id);
    if (!['campaign_delivery_started', 'clickbank_sale_detected'].includes(record.eventType)) onCaptureHistoryOpened(String(record.id));
    renderCaptureHistory();
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    return true;
  }

  document.addEventListener('google-ads-capture-history-pruned', event => {
    const history = event.detail?.history;
    if (!Array.isArray(history)) return;
    state.captureHistory = mergeGoogleAdsCaptureHistory(history, getCampaignDeliveryHistorySnapshot());
    const availableIds = new Set(state.captureHistory.map(record => record?.id).filter(Boolean));
    if (state.captureHistorySelectedId && !availableIds.has(state.captureHistorySelectedId)) state.captureHistorySelectedId = null;
    renderCaptureHistory();
  });

  document.addEventListener('google-ads-capture-snapshots-updated', event => {
    const snapshots = event.detail?.snapshots;
    if (!Array.isArray(snapshots)) return;
    state.captureSnapshots = snapshots;
    if (Number.isInteger(Number(event.detail?.retentionLimit))) {
      state.captureSnapshotRetentionLimit = normalizeGoogleAdsCaptureSnapshotRetention(event.detail.retentionLimit);
      if (!state.captureSnapshotRetentionApplying) state.captureSnapshotRetentionDraft = String(state.captureSnapshotRetentionLimit);
    }
    renderCaptureHistory();
  });

  autoUpdateDialog.addEventListener('click', event => {
    if (event.target === autoUpdateDialog) {
      const bounds = autoUpdateDialog.getBoundingClientRect();
      const clickedOutside = event.clientX < bounds.left || event.clientX > bounds.right
        || event.clientY < bounds.top || event.clientY > bounds.bottom;
      if (clickedOutside) {
        autoUpdateDialog.close();
        return;
      }
    }
    const applyRetention = event.target.closest('[data-google-ads-retention-apply]');
    if (applyRetention) {
      const requested = Number(state.captureSnapshotRetentionDraft);
      if (!Number.isInteger(requested) || requested < 1 || requested > 100) {
        state.captureSnapshotRetentionMessage = 'Informe um número inteiro entre 1 e 100.';
        renderCaptureHistory();
        return;
      }
      void (async () => {
        const next = normalizeGoogleAdsCaptureSnapshotRetention(requested), previous = state.captureSnapshotRetentionLimit;
        state.captureSnapshotRetentionApplying = true;
        state.captureSnapshotRetentionMessage = 'Aplicando retenção e ajustando a base local…';
        renderCaptureHistory();
        try {
          if (typeof onCaptureSnapshotRetentionChange !== 'function') throw new Error('O ajuste da retenção real não está disponível nesta tela.');
          if (!writeGoogleAdsCaptureSnapshotRetention(next)) throw new Error('Não foi possível salvar a preferência neste perfil do navegador.');
          const result = await onCaptureSnapshotRetentionChange(next);
          state.captureSnapshotRetentionLimit = normalizeGoogleAdsCaptureSnapshotRetention(result?.retentionLimit ?? next);
          state.captureSnapshotRetentionDraft = String(state.captureSnapshotRetentionLimit);
          state.captureSnapshots = Array.isArray(result?.snapshots) ? result.snapshots : state.captureSnapshots;
          state.captureSnapshotRetentionMessage = `Retenção aplicada: ${state.captureSnapshotRetentionLimit} snapshot(s) automáticos D0/D−1. ${result?.changed ? 'Os snapshots excedentes mais antigos foram removidos da base local.' : 'A base já estava dentro desse limite.'}`;
        } catch (error) {
          state.captureSnapshotRetentionLimit = previous;
          state.captureSnapshotRetentionDraft = String(previous);
          writeGoogleAdsCaptureSnapshotRetention(previous);
          state.captureSnapshotRetentionMessage = `Não foi possível aplicar a retenção; a configuração anterior foi mantida. ${error?.message || ''}`;
        } finally {
          state.captureSnapshotRetentionApplying = false;
          renderCaptureHistory();
        }
      })();
    }
  });

  captureHistoryArea.addEventListener('change',event=>{
    const select=event.target.closest('[data-policy-select]'),all=event.target.closest('[data-policy-select-all]');if(!select&&!all)return;
    const id=String(state.captureHistorySelectedId),saved=policySnapshots.get(id),rows=saved?.results?policyReviewRows(saved.results,saved.reviews):[],selection=policyBulkSelections.get(id)||new Set();policyBulkSelections.set(id,selection);
    const eligible=row=>policyAdKey(row)&&!removedPolicyAds.has([row.item.customerId,row.ad.adGroupId,row.ad.adId].join(':'));
    if(all){for(const row of rows)if(eligible(row)){const key=policyAdKey(row);if(all.checked)selection.add(key);else selection.delete(key)}}
    else{const row=rows[Number(select.dataset.policySelect)];if(row&&eligible(row)){const key=policyAdKey(row);if(select.checked)selection.add(key);else selection.delete(key)}}
    renderCaptureHistory();
  });
  captureHistoryArea.addEventListener('click', event => {
    const bulkButton=event.target.closest('[data-policy-bulk-remove]');
    if(bulkButton){
      if(policyBulkBusy)return;const snapshotId=String(state.captureHistorySelectedId),saved=policySnapshots.get(snapshotId),rows=saved?.results?policyReviewRows(saved.results,saved.reviews):[],selection=policyBulkSelections.get(snapshotId)||new Set(),items=selectedPolicyAds(rows,selection).filter(item=>!removedPolicyAds.has([item.identity.customerId,item.identity.adGroupId,item.identity.adId].join(':')));if(!items.length)return;
      const dialog=document.createElement('dialog');dialog.className='google-ads-auto-update-dialog';
      dialog.innerHTML=`<div class="google-ads-auto-update-dialog-content"><h2>Remover anúncios selecionados</h2><p>A remoção é definitiva. Serão removidos ${items.length} anúncio(s), com uma confirmação para cada resultado. A execução será interrompida se houver falha ou resultado incerto.</p><ul>${items.map(item=>`<li>${escapeHtml(item.campaignName)} · conta ${escapeHtml(item.identity.customerId)} · grupo ${escapeHtml(item.identity.adGroupId)} · anúncio ${escapeHtml(item.identity.adId)}</li>`).join('')}</ul><p role="status" aria-live="polite"></p><div class="google-ads-auto-update-dialog-actions"><button type="button" class="btn" data-cancel>Cancelar</button><button type="button" class="btn primary" data-confirm>Confirmar remoção</button></div></div>`;
      document.body.append(dialog);const cancel=dialog.querySelector('[data-cancel]'),confirm=dialog.querySelector('[data-confirm]'),status=dialog.querySelector('[role="status"]');const preventCancel=e=>e.preventDefault();dialog.addEventListener('close',()=>dialog.remove(),{once:true});cancel.addEventListener('click',()=>dialog.close());
      confirm.addEventListener('click',async()=>{if(policyBulkBusy)return;policyBulkBusy=true;confirm.disabled=true;cancel.disabled=true;dialog.addEventListener('cancel',preventCancel);try{
        const [service,central]=await Promise.all([import('./google-ads-campaign-actions-service.mjs?v=14'),import('./google-ads-policy-central.mjs?v=4')]);const client=central.createPolicyCentral();
        const outcome=await removePolicyAdsSequentially({items,remove:async identity=>{await service.removeGoogleAdsPolicyAd(identity);removedPolicyAds.add([identity.customerId,identity.adGroupId,identity.adId].join(':'));selection.delete(JSON.stringify(Object.values(identity)))},markReviewed:async identity=>{saved.reviews=await client.markAdReviewed(snapshotId,identity)},onProgress:({item,status:stage,results})=>{status.textContent=`${stage==='removido'?'Confirmado':'Processando'} ${stage==='removido'?results.length:results.length+1} de ${items.length}: ${item.campaignName}…`}});
        const removed=outcome.results.filter(result=>result.status==='removido').length,partial=outcome.results.find(result=>result.status!=='removido');status.textContent=partial?`${removed} anúncio(s) removido(s) e analisado(s). ${partial.status==='registro_pendente'?'Anúncio removido, mas análise não registrada.':'Remoção não confirmada; confira o anúncio no Google Ads antes de repetir.'} ${outcome.notRun.length} não enviado(s). ${partial.message}`:`Remoção concluída: ${removed} anúncio(s) removido(s) e analisado(s).`;
        document.dispatchEvent(new CustomEvent('google-ads-policy-review-updated',{detail:{snapshotId}}));
      }catch(error){status.textContent=`Não foi possível concluir o lote. Confira os resultados antes de repetir. ${String(error?.message||'')}`}finally{policyBulkBusy=false;confirm.remove();cancel.disabled=false;cancel.textContent='Fechar';dialog.removeEventListener('cancel',preventCancel);renderCaptureHistory()}});
      dialog.showModal();return;
    }
    const removeButton=event.target.closest('[data-policy-remove]');
    if(removeButton){
      const saved=policySnapshots.get(String(state.captureHistorySelectedId)),rows=saved?.results?policyReviewRows(saved.results,saved.reviews):[],row=rows[Number(removeButton.dataset.policyRemove)];
      if(!row)return;
      const {item,ad}=row,manager=String(item.managerCustomerId||''),customer=String(item.customerId||''),campaign=String(item.campaignId||''),group=String(ad.adGroupId||''),adId=String(ad.adId||'');
      if(!/^\d{10}$/.test(manager)||!/^\d{10}$/.test(customer)||![campaign,group,adId].every(id=>/^[1-9]\d{0,19}$/.test(id))){void globalThis.HubDialogs.alert('A MCC, conta ou anúncio não têm identificadores suficientes para remoção segura.');return}
      const reasons=[...new Set(rows.filter(other=>String(other.item.customerId)===customer&&String(other.item.campaignId)===campaign&&String(other.ad.adGroupId)===group&&String(other.ad.adId)===adId).map(other=>other.topic.topic))];
      const dialog=document.createElement('dialog');dialog.className='google-ads-auto-update-dialog';
      dialog.innerHTML=`<div class="google-ads-auto-update-dialog-content"><h2>Remover anúncio</h2><p>A remoção é definitiva para este anúncio e afeta todos os motivos vinculados a ele.</p><p><strong>Campanha:</strong> ${escapeHtml(item.campaignName||campaign)}<br><strong>Conta:</strong> ${escapeHtml(customer)} · <strong>Grupo:</strong> ${escapeHtml(group)} · <strong>Anúncio:</strong> ${escapeHtml(adId)}</p><p><strong>Motivos nesta captura:</strong> ${reasons.map(escapeHtml).join(', ')}</p><p role="status" aria-live="polite"></p><div class="google-ads-auto-update-dialog-actions"><button type="button" class="btn" data-cancel>Cancelar</button><button type="button" class="btn primary" data-confirm>Remover anúncio</button></div></div>`;
      document.body.append(dialog);const cancel=dialog.querySelector('[data-cancel]'),confirm=dialog.querySelector('[data-confirm]'),status=dialog.querySelector('[role="status"]');
      dialog.addEventListener('close',()=>dialog.remove(),{once:true});cancel.addEventListener('click',()=>dialog.close());
      confirm.addEventListener('click',async()=>{confirm.disabled=true;cancel.disabled=true;dialog.addEventListener('cancel',preventCancel);status.textContent='Solicitando remoção e verificando no Google Ads…';try{const service=await import('./google-ads-campaign-actions-service.mjs?v=14');await service.removeGoogleAdsPolicyAd({managerCustomerId:manager,customerId:customer,campaignId:campaign,adGroupId:group,adId});removedPolicyAds.add([customer,group,adId].join(':'));status.textContent='Remoção confirmada. Registrando análise…';try{const central=await import('./google-ads-policy-central.mjs?v=3');saved.reviews=await central.createPolicyCentral().markAdReviewed(String(state.captureHistorySelectedId),{managerCustomerId:manager,customerId:customer,campaignId:campaign,adGroupId:group,adId});document.dispatchEvent(new CustomEvent('google-ads-policy-review-updated',{detail:{snapshotId:state.captureHistorySelectedId}}));dialog.close();renderCaptureHistory()}catch(markError){status.textContent='Anúncio removido, mas não foi possível marcar os motivos como analisados. Use Marcar como analisado nas linhas correspondentes.';cancel.disabled=false;cancel.textContent='Fechar';dialog.removeEventListener('cancel',preventCancel);renderCaptureHistory()}}catch(error){status.textContent='Não foi possível confirmar a remoção. Confira o anúncio no Google Ads antes de repetir. '+String(error?.message||'');confirm.disabled=true;cancel.disabled=false;cancel.textContent='Fechar';dialog.removeEventListener('cancel',preventCancel)}});
      function preventCancel(e){e.preventDefault()}
      dialog.showModal();return;
    }
    const reviewButton=event.target.closest('[data-policy-review]');
    if(reviewButton){const id=state.captureHistorySelectedId,saved=policySnapshots.get(id),row=saved?.results?policyReviewRows(saved.results,saved.reviews)[Number(reviewButton.dataset.policyReview)]:null;if(!row||row.reviewedAtUtc)return;reviewButton.disabled=true;import('./google-ads-policy-central.mjs?v=4').then(module=>module.createPolicyCentral().markReviewed(String(id),row.key)).then(reviews=>{saved.reviews=reviews;document.dispatchEvent(new CustomEvent('google-ads-policy-review-updated',{detail:{snapshotId:id}}));if(typeof BroadcastChannel!=='undefined'){const channel=new BroadcastChannel('painel-campanhas');channel.postMessage({type:'google-ads-policy-review-updated',snapshotId:id});channel.close()}renderCaptureHistory()}).catch(()=>{reviewButton.disabled=false;void globalThis.HubDialogs.alert('Não foi possível salvar a análise na base central.')});return}
    const accountLink = event.target.closest('[data-google-ads-open-account]');
    if (accountLink) {
      event.preventDefault();
      const customerId=accountLink.dataset.googleAdsOpenAccount;
      const captures=typeof getApiCapturesSnapshot==='function'?getApiCapturesSnapshot():[];
      const accountName=accountLink.dataset.accountName||(Array.isArray(captures)?[...captures].reverse().find(item=>String(item?.customerId||'').replace(/\D/g,'')===customerId&&item?.accountName)?.accountName:'')||'';
      Promise.resolve(onOpenCampaignList({customerId,accountName})).catch(error => { void globalThis.HubDialogs.alert(String(error?.message || 'Não foi possível abrir a lista de campanhas.')); });
      return;
    }
    const select = event.target.closest('[data-google-ads-history-select]');
    if (select) {
      const recordId = select.dataset.googleAdsHistorySelect;
      const isOpening = state.captureHistorySelectedId !== recordId;
      state.captureHistorySelectedId = isOpening ? recordId : null;
      if (isOpening) {
        loadPolicySnapshot(recordId);
        const openedRecord = (reconciledCaptureHistoryCache || state.captureHistory).find(item => String(item?.id || '') === recordId);
        if (!['campaign_delivery_started', 'clickbank_sale_detected'].includes(openedRecord?.eventType)) onCaptureHistoryOpened(recordId);
      }
      renderCaptureHistory();
      return;
    }
    const observedDiary = event.target.closest('[data-google-ads-history-observed-diary]');
    if (observedDiary) {
      const record = (reconciledCaptureHistoryCache || state.captureHistory).find(item => item.id === state.captureHistorySelectedId);
      const index = Number(observedDiary.dataset.googleAdsHistoryObservedDiary);
      const campaign = Number.isInteger(index) && index >= 0 ? observedClicksWithoutBaseline(record, captureHistorySnapshot(record))[index] : null;
      if (campaign?.campaignInternalId && campaign.campaignName && typeof onOpenCampaignDiary === 'function') onOpenCampaignDiary({campaignInternalId:campaign.campaignInternalId,campaignName:campaign.campaignName});
      return;
    }
    const diaryButton = event.target.closest('[data-google-ads-history-diary]');
    if (diaryButton) {
      const record = (reconciledCaptureHistoryCache || state.captureHistory).find(item => item.id === state.captureHistorySelectedId)
        || state.captureHistory.find(item => item.id === state.captureHistorySelectedId);
      const index = Number(diaryButton.dataset.googleAdsHistoryDiary);
      const change = Number.isInteger(index) && index >= 0 ? record?.changes?.[index] : null;
      if (change && typeof onOpenCampaignDiary === 'function') onOpenCampaignDiary({campaignInternalId:change.campaignInternalId,campaignName:change.campaignName});
      return;
    }
    const observedPauseButton = event.target.closest('[data-google-ads-record-observed-pause]');
    if (observedPauseButton) {
      const record = state.captureHistory.find(item => item.id === state.captureHistorySelectedId);
      const changeIndex = Number(observedPauseButton.dataset.googleAdsRecordObservedPause);
      const change = Number.isInteger(changeIndex) && changeIndex >= 0 ? record?.changes?.[changeIndex] : null;
      if (!change || !record || !captureHistoryCanRecordObservedPause(change, record)) return;
      const status = (Array.isArray(change.fields) ? change.fields : []).find(field => field?.key === 'campaignStatus' || field?.key === 'primaryStatus');
      const interval = googleAdsObservedPauseIntervalForChange(change, record);
      if (!status || !interval) return;
      observedPauseButton.disabled = true;
      observedPauseButton.textContent = 'Registrando…';
      onRecordObservedPause({
        campaignId: change.campaignInternalId,
        googleCampaignId: change.campaignId,
        managerCustomerId: change.managerCustomerId,
        customerId: change.customerId,
        managerName: change.managerName,
        accountName: change.accountName,
        campaignName: change.campaignName,
        captureRecordId: record.id,
        observedFromUtc: interval.observedFromUtc,
        observedToUtc: interval.observedToUtc,
        beforeStatus: status.before,
        afterStatus: status.after,
      }).then(result => {
        if (!result?.changed) {
          observedPauseButton.textContent = 'Já registrada';
          observedPauseButton.title = 'Esta transição já possui um registro no Diário e no histórico.';
          return;
        }
        renderCaptureHistory();
      }).catch(error => {
        observedPauseButton.disabled = false;
        observedPauseButton.textContent = 'Falha ao registrar';
        observedPauseButton.title = String(error?.message || 'Não foi possível salvar o registro.');
      });
      return;
    }
    const more = event.target.closest('[data-google-ads-history-more]');
    if (!more) return;
    const recordId = more.dataset.googleAdsHistoryMore;
    state.captureHistoryPageLimits.set(recordId, (state.captureHistoryPageLimits.get(recordId) || 20) + 20);
    const record = state.captureHistory.find(item => item.id === recordId);
    if (record && state.captureHistorySelectedId === recordId) renderCaptureHistory();
  });
  document.addEventListener('google-ads-policy-snapshot-updated',event=>{policyFirstObservationPromise=null;const id=String(event.detail?.snapshotId||'');if(id)refreshPolicySnapshot(id)});
  document.addEventListener('google-ads-policy-review-updated',()=>{for(const id of policySnapshots.keys())refreshPolicySnapshot(id)});
  window.addEventListener('focus',()=>{for(const id of policySnapshots.keys())refreshPolicySnapshot(id);if(root.isConnected&&state.captureHistorySelectedId)void refreshHistoryFinalHosts()});

  root.addEventListener('change', event => {
    const historyLimitInput = event.target.closest('#googleAdsCaptureHistoryDisplayLimit');
    if (historyLimitInput) {
      if (!historyLimitInput.value.trim()) {
        historyLimitInput.value = String(state.captureHistoryDisplayLimit);
        return;
      }
      const requested = Number(historyLimitInput.value);
      if (!Number.isInteger(requested)) {
        historyLimitInput.value = String(state.captureHistoryDisplayLimit);
        return;
      }
      const next = normalizeGoogleAdsCaptureHistoryDisplayLimit(requested);
      if (!writeGoogleAdsCaptureHistoryDisplayLimit(next)) {
        historyLimitInput.value = String(state.captureHistoryDisplayLimit);
        return;
      }
      state.captureHistoryDisplayLimit = next;
      renderCaptureHistory();
      return;
    }
  });

  function updateCaptureSnapshotRetentionDraft(event) {
    const input = event.target.closest('#googleAdsCaptureSnapshotRetention');
    if (!input) return;
    state.captureSnapshotRetentionDraft = input.value;
    const requested = Number(input.value), valid = Number.isInteger(requested) && requested >= 1 && requested <= 100;
    const applyButton = captureSnapshotRetentionArea?.querySelector('[data-google-ads-retention-apply]');
    if (applyButton) applyButton.disabled = state.captureSnapshotRetentionApplying || !valid || requested === state.captureSnapshotRetentionLimit;
  }

  autoUpdateDialog.addEventListener('input', updateCaptureSnapshotRetentionDraft);
  autoUpdateDialog.addEventListener('change', updateCaptureSnapshotRetentionDraft);

  async function loadAccounts({refreshHostinger = false} = {}) {
    if (!state.tokenReady) {
      setMessage('Configure primeiro o token compartilhado em Configurações globais.', true);
      return false;
    }
    const previousAccounts = state.accounts;
    state.accountsPending = true;
    clearReports();
    syncButtonAvailability();
    setMessage(refreshHostinger
      ? 'Consultando as MCCs do Google Ads e atualizando os sites Hostinger…'
      : 'Consultando as MCCs autorizadas no Google Ads…');
    renderReport();
    try {
      const results = await Promise.allSettled([
        refreshGoogleAdsAccountsDirectory(),
        ...(refreshHostinger ? [refreshHostingerSitesDirectory()] : []),
      ]);
      const googleResult = results[0];
      const hostingerResult = refreshHostinger ? results[1] : null;
      const messages = [];
      let hasError = false;

      if (googleResult.status === 'fulfilled') {
        const refreshed = googleResult.value;
        state.accounts = refreshed.accounts;
        if (state.accounts.warningCount) messages.push(`Google Ads: lista atualizada com ${state.accounts.warningCount} aviso(s); algumas contas não responderam.${refreshed.persisted ? ' A lista acessível foi guardada neste perfil.' : ' O armazenamento local falhou; a lista fica disponível nesta sessão.'}`);
        else if (state.accounts.accounts.length) messages.push(`Google Ads: ${state.accounts.accounts.length} conta(s) acessível(is) atualizada(s) e ${refreshed.persisted ? 'guardada(s) neste perfil' : 'mantida(s) nesta sessão'}.`);
        else {
          messages.push('Google Ads: nenhuma conta de anúncios foi encontrada nas MCCs acessíveis.');
          hasError = true;
        }
      } else {
        state.accounts = previousAccounts;
        clearReports();
        messages.push(`Google Ads: a atualização falhou; mantive as ${previousAccounts?.accounts.length || 0} conta(s) já guardadas. ${googleResult.reason?.message || ''}`.trim());
        hasError = true;
      }

      if (hostingerResult) {
        if (hostingerResult.status === 'fulfilled') {
          const refreshed = hostingerResult.value;
          const hostingerSitesSyncNote = `Hostinger: ${refreshed.sites.length} site(s), atualizado(s) ${refreshed.checkedAtUtc ? `às ${directoryDateLabel(refreshed.checkedAtUtc)}` : 'agora'}`;
          messages.push(`${hostingerSitesSyncNote}; cache local renovado.`);
        } else {
          messages.push(`Hostinger: não foi possível atualizar os sites; o cache anterior foi mantido. ${hostingerResult.reason?.message || ''}`.trim());
          hasError = true;
        }
      }

      updateManagerOptions();
      renderReport();
      setMessage(messages.join(' '), hasError);
      return googleResult.status === 'fulfilled';
    } finally {
      state.accountsPending = false;
      syncButtonAvailability();
      updateAccountOptions();
    }
  }

  async function runReport() {
    if (!state.tokenReady) {
      setMessage('Configure primeiro o token compartilhado em Configurações globais.', true);
      return;
    }
    const accounts = selectedAccounts();
    if (!state.accounts || !accounts.length) {
      setMessage('Atualize o diretório em Integrações → Configurações globais e selecione pelo menos uma conta Google Ads.', true);
      return;
    }
    const dateRange = validateGoogleAdsDateRange(dateFromInput.value, dateToInput.value);
    if (!dateRange.valid) {
      setMessage(dateRange.reason === 'date_range_too_large' ? 'O período máximo por consulta é de 366 dias.' : 'Confira as datas: o início deve ser anterior ou igual ao fim.', true);
      return;
    }
    const dateFrom = dateFromInput.value;
    const dateTo = dateToInput.value;
    state.pendingClosure = null;
    state.closeoutSavedAt = '';
    state.reportPending = true;
    state.report = [];
    state.reportFailures = [];
    state.reportPageLimits.clear();
    state.dailyMode = null;
    syncButtonAvailability();
    
    reportButton.textContent = 'Consultando…';
    state.dailyReport = null;
    renderReport();
    setMessage(`Consultando ${accounts.length} conta(s) em sequência, em modo somente leitura…`);
    try {
      for (const [index, account] of accounts.entries()) {
        try {
          const payload = await fetchGoogleAdsReport({
            managerCustomerId: account.managerCustomerId,
            customerId: account.customerId,
            dateFrom,
            dateTo,
          });
          state.report.push({
            ...normalizeGoogleAdsReport({
              ...payload,
              currency_code: payload.currency_code || account.currencyCode,
              time_zone: payload.time_zone || account.timeZone,
            }),
            accountName: account.name,
          });
        } catch (error) {
          state.reportFailures.push({ accountName: account.name, message: error.message || 'Falha ao consultar esta conta.' });
        }
        setMessage(`Consulta agregada: ${index + 1} de ${accounts.length} conta(s) processada(s)…`);
      }
      const succeeded = state.report.length;
      const failed = state.reportFailures.length;
      if (!succeeded) setMessage(`Nenhuma das ${accounts.length} conta(s) pôde ser consultada. Confira os erros listados.`, true);
      else if (failed) setMessage(`Consulta concluída parcialmente: ${succeeded} de ${accounts.length} conta(s) carregada(s); ${failed} falhou. Cada resultado permanece separado por conta e moeda.`);
      else setMessage(`Consulta concluída para ${succeeded} conta(s). Os resultados permanecem separados por conta e moeda, somente nesta tela.`);
    } finally {
      state.reportPending = false;
      syncButtonAvailability();
      reportButton.textContent = 'Consultar desempenho';
      renderReport();
    }
  }

  async function runSearchTermsReport() {
    if (!state.tokenReady) {
      setMessage('Configure primeiro o token compartilhado em Configurações globais.', true);
      return;
    }
    const accounts = selectedAccounts();
    if (!state.accounts || !accounts.length) {
      setMessage('Atualize o diretório em Integrações → Configurações globais e selecione pelo menos uma conta Google Ads.', true);
      return;
    }
    const dateFrom = dateFromInput.value;
    const dateTo = dateToInput.value;
    const range = validateGoogleAdsSearchTermsDateRange(dateFrom, dateTo);
    if (!range.valid) {
      setMessage(range.reason === 'search_terms_date_range_too_large'
        ? 'A consulta de termos de pesquisa permite no máximo 31 dias. Reduza o período selecionado.'
        : 'Confira as datas: o início deve ser anterior ou igual ao fim.', true);
      return;
    }

    state.searchTermsReports = [];
    state.searchTermsFailures = [];
    state.searchTermsPending = true;
    state.searchTermsProgress = `Preparando consulta para ${accounts.length} conta(s)…`;
    state.searchTermsTotalAccounts = accounts.length;
    state.searchTermsDateFrom = dateFrom;
    state.searchTermsDateTo = dateTo;
    state.searchTermsVisibleCount = GOOGLE_ADS_SEARCH_TERMS_PAGE_SIZE;
    searchTermsArea.hidden = false;
    syncButtonAvailability();
    renderSearchTermsResults();
    setMessage(`Consultando termos de pesquisa em ${accounts.length} conta(s), em sequência e somente para campanhas Search…`);
    try {
      const result = await queryGoogleAdsSearchTerms({
        accounts,
        managers: state.accounts?.managers || [],
        dateFrom,
        dateTo,
        onProgress: ({ phase, account, index, total, ok, report, failure }) => {
          state.searchTermsProgress = phase === 'started'
            ? `Consultando ${account.name} · ${index + 1} de ${total}…`
            : `${index + 1} de ${total} conta(s) processada(s)${ok ? '' : ' · houve falha'}…`;
          if (phase === 'completed') {
            if (ok) state.searchTermsReports.push(report);
            else state.searchTermsFailures.push(failure);
          }
          renderSearchTermsResults();
        },
      });
      state.searchTermsReports = result.reports;
      state.searchTermsFailures = result.failures;
      const succeeded = state.searchTermsReports.length;
      const failed = state.searchTermsFailures.length;
      if (!succeeded) setMessage(`Nenhuma das ${accounts.length} conta(s) retornou uma consulta completa. Confira os erros exibidos.`, true);
      else if (failed) setMessage(`Consulta parcial: ${succeeded} de ${accounts.length} conta(s) retornaram dados completos; ${failed} falhou. Nenhum resultado foi gravado.`);
      else setMessage(`Consulta concluída para ${succeeded} conta(s). Os termos aparecem somente nesta tela; nada foi gravado.`);
    } finally {
      state.searchTermsPending = false;
      state.searchTermsProgress = '';
      syncButtonAvailability();
      renderSearchTermsResults();
    }
  }

  async function runDailyReport() {
    if (!state.tokenReady) {
      setMessage('Configure primeiro o token compartilhado em Configurações globais.', true);
      return;
    }
    const accounts = selectedAccounts();
    if (!state.accounts || !accounts.length) {
      setMessage('Atualize o diretório em Integrações → Configurações globais e selecione pelo menos uma conta Google Ads.', true);
      return;
    }
    const dateRange = validateGoogleAdsDailyDateRange(dateFromInput.value, dateToInput.value);
    if (!dateRange.valid) {
      setMessage(dateRange.reason === 'daily_date_range_too_large' ? 'A prévia diária aceita no máximo 14 dias. Reduza o período.' : 'Confira as datas: o início deve ser anterior ou igual ao fim.', true);
      return;
    }
    const dateFrom = dateFromInput.value;
    const dateTo = dateToInput.value;
    state.pendingClosure = null;
    state.closeoutSavedAt = '';
    const accountWithOpenDay = accounts.find(account => dateTo >= todayInTimeZone(account.timeZone));
    if (accountWithOpenDay) {
      setMessage(`Para comparar com o manifesto, use dias fechados em todas as contas selecionadas. “${accountWithOpenDay.name}” ainda está no dia ${todayInTimeZone(accountWithOpenDay.timeZone)}; ajuste “Até” para D−1 ou antes.`, true);
      return;
    }
    let comparisonSnapshot = null;
    let comparisonSnapshotError = '';
    try {
      comparisonSnapshot = typeof getComparisonSnapshot === 'function' ? getComparisonSnapshot() : null;
    } catch (error) {
      comparisonSnapshotError = error.message || 'Os dados MCC não puderam ser lidos.';
    }
    state.reportPending = true;
    state.report = null;
    state.reportFailures = [];
    state.dailyReport = [];
    state.dailyFailures = [];
    state.dailyComparison = null;
    state.captureDiff = null;
    state.dailyMode = null;
    state.reportPageLimits.clear();
    syncButtonAvailability();
    
    dailyReportButton.textContent = 'Consultando série diária…';
    renderReport();
    setMessage(`Consultando até 14 dias em sequência para ${accounts.length} conta(s), campanha e data. A prévia não grava dados no Hub…`);
    try {
      for (const [index, account] of accounts.entries()) {
        try {
          const payload = await fetchGoogleAdsDailyReport({
            managerCustomerId: account.managerCustomerId,
            customerId: account.customerId,
            dateFrom,
            dateTo,
          });
          state.dailyReport.push({
            ...normalizeGoogleAdsDailyReport({
              ...payload,
              currency_code: payload.currency_code || account.currencyCode,
              time_zone: payload.time_zone || account.timeZone,
            }),
            accountName: account.name,
            managerCustomerId: account.managerCustomerId,
          });
          if (comparisonSnapshotError) {
            state.dailyComparison = { available: false, accounts: [], errorMessage: comparisonSnapshotError };
          } else {
            try {
              state.dailyComparison = compareGoogleAdsDailyReports(state.dailyReport, comparisonSnapshot, { dateFrom, dateTo });
            } catch (error) {
              state.dailyComparison = { available: false, accounts: [], errorMessage: error.message || 'Erro ao processar os dados do manifesto.' };
            }
          }
        } catch (error) {
          state.dailyFailures.push({ accountName: account.name, message: error.message || 'Falha ao consultar esta conta.' });
        }
        const rowsLoaded = state.dailyReport.reduce((total, report) => total + report.rows.length, 0);
        setMessage(`Prévia diária: ${index + 1} de ${accounts.length} conta(s) processada(s), ${rowsLoaded.toLocaleString('pt-BR')} linha(s) carregada(s)…`);
      }
      const succeeded = state.dailyReport.length;
      const failed = state.dailyFailures.length;
      const rowsLoaded = state.dailyReport.reduce((total, report) => total + report.rows.length, 0);
      if (!succeeded) setMessage(`Nenhuma das ${accounts.length} conta(s) pôde ser consultada. Confira os erros listados.`, true);
      else if (failed) setMessage(`Prévia diária parcial: ${succeeded} de ${accounts.length} conta(s) carregada(s), ${failed} falhou; ${rowsLoaded.toLocaleString('pt-BR')} linha(s) nas contas concluídas. Os dados ficam somente nesta tela.`);
      else setMessage(`Prévia diária concluída para ${succeeded} conta(s): ${rowsLoaded.toLocaleString('pt-BR')} linha(s). Cada resultado fica separado por conta e moeda, somente nesta tela.`);
    } finally {
      state.reportPending = false;
      syncButtonAvailability();
      dailyReportButton.textContent = 'Prévia diária para comparar';
      renderReport();
    }
  }

  async function runCurrentDayFeed({ previewOnly = false, accountsOverride = null, closeoutMode = false, activeCampaignsOnly = false } = {}) {
    if (!state.tokenReady) {
      setMessage('Configure primeiro o token compartilhado em Configurações globais.', true);
      return;
    }
    const accounts = Array.isArray(accountsOverride) ? accountsOverride : selectedAccounts();
    if ((!state.accounts && !Array.isArray(accountsOverride)) || !accounts.length) {
      setMessage('Atualize o diretório em Integrações → Configurações globais e selecione pelo menos uma conta Google Ads.', true);
      return;
    }
    if (typeof (previewOnly ? onPreviewDailyCaptures : onSaveDailyCaptures) !== 'function') {
      setMessage('A gravação local da captura paralela não está disponível nesta tela.', true);
      return;
    }

    const reports = [];
    const failures = [];
    const activeOnlyQuery = closeoutMode && activeCampaignsOnly;
    const queryDates = {}, queryStartDates = {};
    state.closeoutQueryMode = activeOnlyQuery ? 'active' : 'all';
    state.pendingClosure = null;
    state.closeoutSavedAt = '';
    state.reportPending = true;
    state.report = null;
    state.reportFailures = [];
    state.dailyReport = [];
    state.dailyFailures = failures;
    state.dailyComparison = null;
    state.captureDiff = null;
    state.d0Comparison = null;
    state.pendingD0Capture = null;
    state.d0ComparisonPageLimit = GOOGLE_ADS_INITIAL_RENDER_ROWS;
    d0ComparisonArea.hidden = true;
    d0ComparisonArea.innerHTML = '';
    state.dailyMode = previewOnly ? 'normalized-loading' : 'feed-preview';
    state.reportPageLimits.clear();
    syncButtonAvailability();
    
    if (previewOnly) normalizedPreviewButton.textContent = 'Conferindo os dados…';
    else if (Array.isArray(accountsOverride)) feedAllAccountsButton.textContent = 'Consultando todas as contas…';
    else feedTodayButton.textContent = 'Consultando e salvando…';
    renderReport();
    const captureWindowDays = closeoutMode ? 'yesterday' : state.captureWindowDays;
    const captureWindowText = captureWindowLabel(captureWindowDays);
    const businessDayCapture = String(captureWindowDays) === 'yesterday';
    const businessDayPreview = previewOnly && businessDayCapture;
    const businessDate = businessDayCapture
      ? previousDate(strictTodayInTimeZone('America/Sao_Paulo'))
      : null;
    const selectedManager = state.accounts?.managers.find(item => managerKey(item) === state.selectedManagerKey);
    const mccScope = !Array.isArray(accountsOverride) && selectedManager?.customerId
      ? ` da MCC ${selectedManager.name} (${selectedManager.customerId})`
      : Array.isArray(accountsOverride) ? ' de todas as MCCs conectadas' : '';
    const periodText = businessDayCapture
      ? `o dia civil de ontem em São Paulo (${businessDate}, 00:00–23:59)`
      : `${captureWindowText.toLowerCase()} no fuso de cada conta`;
    setMessage(`Consultando ${periodText} para ${accounts.length} conta(s)${mccScope}. Datas fora do período escolhido e o Diário MCC gravado não serão alterados…`);
    const diagnosticOperation = closeoutMode
      ? `Fechamento D−1 · ${activeOnlyQuery ? 'somente ENABLED' : 'todas as campanhas'}`
      : `${previewOnly ? 'Prévia normalizada' : 'Captura API'} · ${captureWindowText}`;
    startQueryDiagnostics(diagnosticOperation, accounts);
    setQueryDiagnosticStage('Consultando métricas e inventário via API');
    await yieldToBrowser();
    let diagnosticStatus = 'complete';
    let finalUrlCacheNote = '';

    try {
      for (const [index, account] of accounts.entries()) {
        const accountStartedAt = startQueryDiagnosticAccount(index);
        let apiMs = null;
        let validationMs = null;
        let accountError = '';
        let validationStartedAt = null;
        try {
          const date = strictTodayInTimeZone(account.timeZone);
          const queryDate = businessDayCapture ? businessDate : captureWindowDays === 'yesterday' ? previousDate(date) : date;
          const range = businessDayCapture
            ? { dateFrom: businessDate, dateTo: businessDate }
            : getApiCaptureDateRange?.(queryDate, captureWindowDays === 'yesterday' ? 1 : Number(captureWindowDays));
          if (!range || range.dateTo !== queryDate || !/^\d{4}-\d{2}-\d{2}$/.test(range.dateFrom) || range.dateFrom > queryDate) throw new Error('A janela segura de captura da API não está disponível nesta versão do Hub.');
          queryDates[account.customerId] = date;
          queryStartDates[account.customerId] = range.dateFrom;
          const apiStartedAt = performance.now();
          updateQueryDiagnosticAccount(index, { phase: 'API', apiStartedAt });
          const [payload, configPayload] = await Promise.all([
            businessDayCapture
              ? fetchGoogleAdsSaoPauloDayReport({ managerCustomerId: account.managerCustomerId, customerId: account.customerId, businessDate, campaignStatusFilter: activeOnlyQuery ? 'ENABLED' : 'ALL' })
              : fetchGoogleAdsDailyReport({ managerCustomerId: account.managerCustomerId, customerId: account.customerId, dateFrom: range.dateFrom, dateTo: queryDate }),
            fetchGoogleAdsConfiguration(account),
          ]).finally(() => {
            apiMs = performance.now() - apiStartedAt;
            updateQueryDiagnosticAccount(index, { apiMs });
          });
          validationStartedAt = performance.now();
          updateQueryDiagnosticAccount(index, { phase: 'Validação', validationStartedAt });
          const configuration = normalizeGoogleAdsConfiguration(configPayload);
          const report = normalizeGoogleAdsDailyReport({
            ...payload,
            currency_code: payload.currency_code || account.currencyCode,
            time_zone: payload.time_zone || account.timeZone,
          });
          if (report.dateFrom !== range.dateFrom || report.dateTo !== queryDate) {
            throw new Error(`O servidor não retornou exatamente a janela selecionada da conta (${range.dateFrom} a ${queryDate}).`);
          }
          if (report.timeZone !== account.timeZone) {
            throw new Error('O fuso horário devolvido pela API diverge do cadastro da conta; nada desta rodada será gravado.');
          }
          if (!report.queryComplete) throw new Error('O serviço PHP precisa ser atualizado para confirmar a cobertura completa da consulta diária.');
          if (businessDayCapture && (report.businessTimeZone !== 'America/Sao_Paulo'
              || report.businessDate !== businessDate
              || report.dateFrom !== businessDate || report.dateTo !== businessDate)) {
            throw new Error('O serviço não confirmou a cobertura completa de ontem no fuso de São Paulo; nenhum dado foi gravado.');
          }
          if (activeOnlyQuery) {
            if (report.campaignStatusFilter !== 'ENABLED') throw new Error('O serviço privado ainda não confirma o filtro de campanhas ENABLED. Publique o PHP privado atualizado antes de usar esta opção.');
            const enabledIds = new Set(configuration.campaigns.filter(item => item.campaignStatus === 'ENABLED').map(item => item.campaignId));
            if (report.rows.some(row => row.campaignStatus !== 'ENABLED' || !enabledIds.has(row.campaignId))) throw new Error('A lista de campanhas ativas mudou entre a consulta de métricas e a consulta de configuração. Gere uma nova prévia; nenhum dado foi gravado.');
          }
          reports.push({ ...report, configuration, activeCampaignsOnly: activeOnlyQuery, accountName: account.name, managerName: account.managerName, managerCustomerId: account.managerCustomerId });
        } catch (error) {
          accountError = error.message || 'Falha ao consultar esta conta.';
          failures.push({ accountName: account.name, message: accountError });
        } finally {
          if (validationStartedAt != null) validationMs = performance.now() - validationStartedAt;
          updateQueryDiagnosticAccount(index, {
            status: accountError ? 'failed' : 'complete',
            phase: accountError ? 'Falhou' : 'Concluída',
            apiMs,
            validationMs,
            totalMs: performance.now() - accountStartedAt,
            error: accountError,
          });
        }
        state.dailyReport = reports;
        updateQueryDiagnosticProgress(`conta ${index + 1}/${accounts.length} · ${account.name}`);
        setMessage(`Janela recente: ${index + 1} de ${accounts.length} conta(s) consultada(s); ${reports.reduce((total, report) => total + report.rows.length, 0).toLocaleString('pt-BR')} linha(s) recebida(s)…`);
      }

      if (!previewOnly) {
        setQueryDiagnosticStage('Atualizando cache local dos destinos finais');
        await yieldToBrowser();
        try {
          const cacheResult = await syncGoogleAdsFinalUrlHostCache(accounts);
          if (cacheResult.failures.length) finalUrlCacheNote = ` O cache de destinos finais falhou para ${cacheResult.failures.length} conta(s); as métricas continuam sendo processadas. ${cacheResult.failures.slice(0, 2).join(' · ')}`;
          else if (cacheResult.refreshedAccounts.length) finalUrlCacheNote = ` Destinos finais atualizados para ${cacheResult.refreshedAccounts.length} conta(s); o cache fica válido por 24 horas.`;
        } catch (error) {
          finalUrlCacheNote = ` O cache de destinos finais não foi atualizado; as métricas continuam sendo processadas. ${String(error?.message || '').slice(0, 220)}`;
        }
      }
      if (failures.length) {
        diagnosticStatus = 'partial';
        state.dailyMode = previewOnly ? 'preview-failed' : 'feed-preview';
        setMessage(`A rodada não foi gravada: ${failures.length} conta(s) falharam. Corrija e repita para salvar o lote completo; nenhuma captura parcial foi aplicada.${finalUrlCacheNote}`, true);
        return;
      }

      setQueryDiagnosticStage('Confirmando datas locais e cobertura da consulta');
      await yieldToBrowser();
      for (const account of accounts) {
        if (strictTodayInTimeZone(account.timeZone) !== queryDates[account.customerId]) {
          throw new Error(`O dia mudou durante a consulta da conta ${account.name}. Rode novamente para gravar o período selecionado com as datas locais consistentes.`);
        }
      }
      if (businessDayCapture && previousDate(strictTodayInTimeZone('America/Sao_Paulo')) !== businessDate) {
        throw new Error('Virou o dia em São Paulo durante a consulta. Atualize a prévia ou repita a captura para consultar o ontem correto; nenhum dado foi gravado.');
      }

      setQueryDiagnosticStage(previewOnly ? 'Calculando prévia local' : 'Gravando captura local');
      await yieldToBrowser();
      const localCaptureStartedAt = performance.now();
      const saved = await (previewOnly ? onPreviewDailyCaptures : onSaveDailyCaptures)(reports, queryDates, queryStartDates, { businessDayPreview, businessDayCapture, activeCampaignsOnly: activeOnlyQuery });
      if (!previewOnly) { refreshCaptureHistory(saved.base); recordCaptureStorageTimings(saved.timings); }
      recordQueryDiagnosticMeasurement(previewOnly ? 'Prévia local da captura' : 'Gravação local da captura', performance.now() - localCaptureStartedAt);
      state.dailyMode = previewOnly ? 'normalized-preview' : 'feed';
      if (previewOnly) {
        const diffStartedAt = performance.now();
        setQueryDiagnosticStage('Comparando com a captura anterior');
        await yieldToBrowser();
        state.captureDiff = buildGoogleAdsCaptureDiff(saved, reports, { activeCampaignsOnly: activeOnlyQuery });
        recordQueryDiagnosticMeasurement('Comparação com a captura anterior', performance.now() - diffStartedAt);
      } else {
        state.captureDiff = null;
      }
      if (previewOnly && closeoutMode) {
        state.pendingClosure = {
          date: businessDate,
          reports,
          queryDates: { ...queryDates },
          queryStartDates: { ...queryStartDates },
          preparedAtUtc: new Date().toISOString(),
          activeCampaignsOnly: activeOnlyQuery,
        };
        state.closeoutDate = businessDate;
      }
      const projectionStartedAt = performance.now();
      setQueryDiagnosticStage('Preparando resultados para a tela');
      await yieldToBrowser();
      state.dailyReport = reports.map(report => {
        const captures = saved.base.google_ads_api_daily_captures.filter(item => item.customerId === report.customerId && item.managerCustomerId === report.managerCustomerId && item.date >= report.dateFrom && item.date <= report.dateTo).sort((a, b) => a.date.localeCompare(b.date));
        const todayCapture = captures.find(item => item.date === report.dateTo);
        return { ...report, rows: captures.flatMap(item => item.rows || []), configuration: todayCapture?.configuration || null, billingPreview: (saved.billingCandidates || []).filter(sale => sale.account.replace(/\D/g, '') === report.customerId) };
      });
      recordQueryDiagnosticMeasurement('Preparação local dos resultados', performance.now() - projectionStartedAt);
      const rowsLoaded = reports.reduce((total, report) => total + report.rows.length, 0);
      const emptyAccounts = reports.filter(report => report.rows.length === 0).length;
      const batch = saved?.projection?.batch || { rows:rowsLoaded, mappedRows:0, unmappedRows:rowsLoaded, ambiguousRows:0 };
      const mappingNote = batch.unmappedRows || batch.ambiguousRows ? ` ${batch.unmappedRows + batch.ambiguousRows} linha(s) ficaram fora da projeção por falta ou ambiguidade de vínculo; sem fallback para métricas MCC.` : '';
      const sourceNote = 'A fonte operacional deste perfil é Google Ads API; métricas ausentes não usam fallback MCC.';
      const directoryWarningNote = Array.isArray(accountsOverride) && state.accounts?.warningCount ? ` A lista de acesso tinha ${state.accounts.warningCount} aviso(s); confirme se as MCCs e contas esperadas aparecem no diretório.` : '';
      const incompleteConfigurations = reports.reduce((total, report) => total + report.configuration.campaigns.filter(row => googleAdsConfigurationIssues(row).length).length, 0);
      setMessage(previewOnly
        ? `Prévia normalizada concluída para ${reports.length} conta(s)${mccScope}: ${batch.mappedRows} linha(s) com vínculo seguro. ${activeOnlyQuery ? 'Somente campanhas ENABLED no momento da consulta; linhas ausentes viraram zero apenas após confirmar consulta e inventário completos. Dados anteriores das demais campanhas são preservados.' : businessDayPreview ? `As métricas cobrem o dia civil de ontem em São Paulo (${businessDate}, até 23:59); status e demais configurações são a fotografia atual.` : 'Veja abaixo as diferenças que a API projetaria.'}${incompleteConfigurations ? ` ${incompleteConfigurations} campanha(s) têm campos de configuração indisponíveis.` : ''} Nenhum dado foi gravado.${mappingNote}`
         : `Captura API de ${businessDayCapture ? `ontem em São Paulo (${businessDate})` : captureWindowText.toLowerCase()} salva para ${reports.length} conta(s), ${saved.savedCaptures} conta/data: ${rowsLoaded.toLocaleString('pt-BR')} linha(s) recebida(s), ${batch.mappedRows} pareada(s), incluindo zeros sustentados por consulta completa e vínculo anterior. ${sourceNote}${mappingNote} ${emptyAccounts ? `${emptyAccounts} conta(s) não retornaram linhas de métricas; ausência sem vínculo prévio não foi convertida em zero.` : ''} Datas fora do período escolhido e o Diário MCC permanecem intactos.${directoryWarningNote}${finalUrlCacheNote}`);
    } catch (error) {
      diagnosticStatus = 'failed';
      state.dailyReport = reports;
      state.dailyMode = 'feed-preview';
      setMessage(error.message || 'Não foi possível gravar a captura paralela da API.', true);
    } finally {
      state.reportPending = false;
      state.closeoutRunning = false;
      syncButtonAvailability();
      updateCloseoutDateLabel();
      updateCaptureWindowLabels();
      setQueryDiagnosticStage('Renderizando resultados da consulta');
      await yieldToBrowser();
      const renderStartedAt = performance.now();
      renderReport();
      recordQueryDiagnosticMeasurement('Renderização final dos resultados', performance.now() - renderStartedAt);
      finishQueryDiagnostics(diagnosticStatus);
    }
  }

  function currentD0ComparisonReports(reports, proposedBase, activeCampaignsOnly) {
    return reports.map(report => {
      const capture = proposedBase?.google_ads_api_daily_captures?.find(item =>
        item.customerId === report.customerId
        && (item.managerCustomerId || null) === (report.managerCustomerId || null)
        && item.date === report.dateTo);
      const configurationById = new Map((report.configuration?.campaigns || []).map(item => [item.campaignId, item]));
      let rows = (capture?.rows || report.rows).map(row => {
        const configured = configurationById.get(String(row.campaignId));
        return configured ? { ...row, campaignName: configured.campaignName || row.campaignName, campaignStatus: configured.campaignStatus || row.campaignStatus } : row;
      });
      let activeCampaignIds;
      if (activeCampaignsOnly) {
        const active = (report.configuration?.campaigns || []).filter(item => item.campaignStatus === 'ENABLED');
        activeCampaignIds = active.map(item => item.campaignId);
        const byId = new Map(rows.map(row => [String(row.campaignId), row]));
        for (const item of active) {
          if (byId.has(item.campaignId)) continue;
          byId.set(item.campaignId, {
            date: report.dateTo,
            campaignId: item.campaignId,
            campaignName: item.campaignName,
            campaignStatus: 'ENABLED',
            impressions: 0,
            clicks: 0,
            costMicros: 0,
            conversions: 0,
            conversionsValue: 0,
            inferredZero: true,
          });
        }
        rows = [...byId.values()].filter(row => activeCampaignIds.includes(String(row.campaignId)));
      }
      return {
        ...report,
        rows,
        ...(activeCampaignsOnly ? { activeCampaignIds } : {}),
      };
    });
  }

  async function previewCurrentD0({ activeCampaignsOnly = false } = {}) {
    if (!state.tokenReady) {
      setMessage('Configure primeiro o token compartilhado em Configurações globais.', true);
      return;
    }
    const accounts = state.accounts?.accounts || [];
    if (!accounts.length) {
      setMessage('Atualize o diretório em Integrações → Configurações globais para comparar D0.', true);
      return;
    }

    let savedCaptures;
    try {
      savedCaptures = typeof getApiCapturesSnapshot === 'function' ? [...getApiCapturesSnapshot()] : [];
      if (!Array.isArray(savedCaptures)) throw new Error('A fotografia local das capturas API está indisponível.');
    } catch (error) {
      setMessage(error.message || 'Não foi possível ler as capturas API anteriores.', true);
      return;
    }
    if (typeof onPreviewDailyCaptures !== 'function' || typeof onSaveDailyCaptures !== 'function') {
      setMessage('A prévia e a gravação local das capturas API não estão disponíveis nesta tela.', true);
      return;
    }

    let reports = [];
    let failures = [];
    const reportResults = new Array(accounts.length);
    const failureResults = new Array(accounts.length);
    const queryDates = {}, queryStartDates = {};
    state.pendingD0Capture = null;
    state.d0QueryMode = activeCampaignsOnly ? 'active' : 'all';
    state.reportPending = true;
    state.d0ComparisonPageLimit = GOOGLE_ADS_INITIAL_RENDER_ROWS;
    state.d0Comparison = { pending: true, activeCampaignsOnly, progress: { completed: 0, total: accounts.length }, accounts: [], failures: [] };
    syncButtonAvailability();
    renderD0Comparison();
    setMessage(`Consultando e preparando a prévia D0 ${activeCampaignsOnly ? 'somente para campanhas ENABLED' : 'de todas as campanhas'} em ${accounts.length} conta(s). Nada será gravado até você clicar em Atualizar base…`);
    startQueryDiagnostics(`Prévia D0 · ${activeCampaignsOnly ? 'somente ENABLED' : 'todas as campanhas'}`, accounts);
    setQueryDiagnosticStage(`Consultando API e inventário · até ${Math.min(GOOGLE_ADS_D0_QUERY_CONCURRENCY, accounts.length)} contas simultâneas`);
    await yieldToBrowser();
    let diagnosticStatus = 'complete';

    try {
      let nextAccountIndex = 0;
      let completed = 0;
      const queryAccount = async () => {
        while (nextAccountIndex < accounts.length) {
          const index = nextAccountIndex++;
          const account = accounts[index];
          const accountStartedAt = startQueryDiagnosticAccount(index);
          let apiMs = null;
          let validationMs = null;
          let accountError = '';
          let validationStartedAt = null;
          try {
            const date = strictTodayInTimeZone(account.timeZone);
            queryDates[account.customerId] = date;
            queryStartDates[account.customerId] = date;
            const apiStartedAt = performance.now();
            updateQueryDiagnosticAccount(index, { phase: 'API', apiStartedAt });
            const [payload, configPayload] = await Promise.all([
              fetchGoogleAdsDailyReport({
                managerCustomerId: account.managerCustomerId,
                customerId: account.customerId,
                dateFrom: date,
                dateTo: date,
              }),
              fetchGoogleAdsConfiguration(account),
            ]).finally(() => {
              apiMs = performance.now() - apiStartedAt;
              updateQueryDiagnosticAccount(index, { apiMs });
            });
            validationStartedAt = performance.now();
            updateQueryDiagnosticAccount(index, { phase: 'Validação', validationStartedAt });
            const report = normalizeGoogleAdsDailyReport({
              ...payload,
              currency_code: payload.currency_code || account.currencyCode,
              time_zone: payload.time_zone || account.timeZone,
            });
            const configuration = normalizeGoogleAdsConfiguration(configPayload);
            if (report.dateFrom !== date || report.dateTo !== date) {
              throw new Error(`A API não retornou exatamente o D0 local (${date}).`);
            }
            if (report.timeZone !== account.timeZone) {
              throw new Error('O fuso horário retornado pela API diverge do diretório conectado.');
            }
            if (!report.queryComplete) throw new Error('A API não confirmou que a consulta diária terminou completamente.');
            if (report.campaignStatusFilter === 'ENABLED') throw new Error('A API retornou somente campanhas ativas; uma comparação completa de D0 exige todas as campanhas.');
            if (configuration.complete !== true
                || configuration.customerId !== account.customerId
                || (configuration.managerCustomerId || null) !== (account.managerCustomerId || null)
                || configuration.currencyCode !== report.currencyCode
                || configuration.currencyCode !== account.currencyCode
                || configuration.timeZone !== report.timeZone
                || configuration.timeZone !== account.timeZone) {
              throw new Error('O inventário de campanhas não corresponde à conta, MCC, moeda e fuso consultados.');
            }
            if (activeCampaignsOnly) {
              const configuredById = new Map(configuration.campaigns.map(item => [item.campaignId, item]));
              const statusChangedDuringQuery = report.rows.some(row => row.campaignStatus
                && configuredById.has(row.campaignId)
                && row.campaignStatus !== configuredById.get(row.campaignId).campaignStatus);
              if (statusChangedDuringQuery) throw new Error('O status mudou entre a consulta de métricas e o inventário. Gere outra prévia para confirmar quais campanhas estão ENABLED.');
            }
            reportResults[index] = {
              ...report,
              customerId: account.customerId,
              configuration,
              accountName: account.name,
              managerName: account.managerName,
              managerCustomerId: account.managerCustomerId,
            };
          } catch (error) {
            accountError = error.message || 'Falha ao consultar esta conta.';
            failureResults[index] = { accountName: account.name, message: accountError };
          } finally {
            if (validationStartedAt != null) validationMs = performance.now() - validationStartedAt;
            updateQueryDiagnosticAccount(index, {
              status: accountError ? 'failed' : 'complete',
              phase: accountError ? 'Falhou' : 'Concluída',
              apiMs,
              validationMs,
              totalMs: performance.now() - accountStartedAt,
              error: accountError,
            });
          }
          completed += 1;
          updateQueryDiagnosticProgress(`${completed}/${accounts.length} conta(s) concluída(s)`);
          const completedReports = reportResults.filter(Boolean);
          const progressStartedAt = performance.now();
          state.d0Comparison = {
            pending: true,
            activeCampaignsOnly,
            progress: { completed, total: accounts.length },
            accounts: compareGoogleAdsD0Snapshots(currentD0ComparisonReports(completedReports, null, activeCampaignsOnly), savedCaptures),
            failures: failureResults.filter(Boolean),
            directoryWarningCount: state.accounts?.warningCount || 0,
          };
          renderD0Comparison();
          recordQueryDiagnosticMeasurement('Comparação progressiva e renderização', performance.now() - progressStartedAt);
          setMessage(`Prévia D0: ${completed} de ${accounts.length} conta(s) consultada(s)…`);
        }
      };
      const workerCount = Math.min(GOOGLE_ADS_D0_QUERY_CONCURRENCY, accounts.length);
      await Promise.all(Array.from({ length: workerCount }, () => queryAccount()));
      reports = reportResults.filter(Boolean);
      failures = failureResults.filter(Boolean);

      setQueryDiagnosticStage('Confirmando datas locais e cobertura completa');
      await yieldToBrowser();
      for (const account of accounts) {
        const queriedDate = queryDates[account.customerId];
        if (queriedDate && strictTodayInTimeZone(account.timeZone) !== queriedDate) {
          throw new Error(`O D0 mudou durante a consulta da conta ${account.name}. Gere outra prévia para usar datas locais consistentes.`);
        }
      }

      let proposedBase = null;
      if (reports.length) {
        setQueryDiagnosticStage('Calculando prévia local da captura');
        await yieldToBrowser();
        const localPreviewStartedAt = performance.now();
        const preview = await onPreviewDailyCaptures(reports, queryDates, queryStartDates, { skipOperationalDiff: true, skipBillingCandidates: true });
        recordQueryDiagnosticMeasurement('Prévia local da captura', performance.now() - localPreviewStartedAt);
        proposedBase = preview?.base || null;
        if (!proposedBase) throw new Error('A prévia local não retornou uma base proposta; nenhum dado foi gravado.');
      }
      const captureReady = failures.length === 0 && !state.accounts?.warningCount && reports.length === accounts.length;
      setQueryDiagnosticStage('Comparando com a última captura D0');
      await yieldToBrowser();
      const finalCompareStartedAt = performance.now();
      const finalComparisonAccounts = compareGoogleAdsD0Snapshots(currentD0ComparisonReports(reports, proposedBase, activeCampaignsOnly), savedCaptures);
      state.d0Comparison = {
        pending: false,
        activeCampaignsOnly,
        captureReady,
        completedAtUtc: new Date().toISOString(),
        accounts: finalComparisonAccounts,
        failures,
        directoryWarningCount: state.accounts?.warningCount || 0,
      };
      recordQueryDiagnosticMeasurement('Comparação final com a última captura', performance.now() - finalCompareStartedAt);
      if (captureReady) {
        state.pendingD0Capture = {
          dateByAccount: { ...queryDates },
          reports,
          queryDates: { ...queryDates },
          queryStartDates: { ...queryStartDates },
          activeCampaignsOnly,
          preparedAtUtc: new Date().toISOString(),
        };
      }
      const comparisonSummary = summarizeD0Comparison(state.d0Comparison);
      const changedCount = comparisonSummary.changedCount;
      if (failures.length) diagnosticStatus = 'partial';
      setMessage(failures.length
        ? `Prévia D0 parcial: ${reports.length} de ${accounts.length} conta(s) consultada(s); ${failures.length} falhou. O lote não pode ser gravado.`
        : state.accounts?.warningCount
          ? `Prévia D0 concluída para ${reports.length} conta(s), mas o diretório tem ${state.accounts.warningCount} aviso(s). Confira a lista antes de gravar; nenhum dado foi salvo.`
          : comparisonSummary.noDifferences
            ? 'Prévia D0 completa: nenhuma diferença encontrada nas campanhas comparáveis. Use “Registrar execução sem diferenças” para salvar a captura e congelar esse resultado no histórico.'
            : !changedCount && !comparisonSummary.comparableCampaignCount
              ? 'Prévia D0 completa, sem campanhas com referência comparável. Use “Registrar consulta” para salvar a captura e deixar esse resultado no histórico.'
              : changedCount
                ? `Prévia D0 pronta: ${changedCount} campanha(s) com diferenças comparáveis. Revise a tabela; clique em Atualizar base para salvar a consulta atual.`
                : 'Prévia D0 sem diferenças nas linhas comparáveis, mas a cobertura da referência não permite afirmar ausência global de mudanças. A gravação ficará identificada como comparação parcial.');
    } catch (error) {
      diagnosticStatus = 'failed';
      state.pendingD0Capture = null;
      state.d0Comparison = {
        pending: false,
        activeCampaignsOnly,
        completedAtUtc: new Date().toISOString(),
        accounts: compareGoogleAdsD0Snapshots(currentD0ComparisonReports(reports, null, activeCampaignsOnly), savedCaptures),
        failures,
        directoryWarningCount: state.accounts?.warningCount || 0,
        error: error.message || 'Não foi possível concluir a prévia D0.',
      };
      setMessage(error.message || 'Não foi possível concluir a prévia D0.', true);
    } finally {
      state.reportPending = false;
      syncButtonAvailability();
      setQueryDiagnosticStage('Renderizando diferenças D0');
      await yieldToBrowser();
      const renderStartedAt = performance.now();
      renderD0Comparison();
      recordQueryDiagnosticMeasurement('Renderização final da comparação D0', performance.now() - renderStartedAt);
      finishQueryDiagnostics(diagnosticStatus);
    }
  }

  async function savePendingD0Capture() {
    const pending = state.pendingD0Capture;
    if (!pending || typeof onSaveDailyCaptures !== 'function') {
      setMessage('Gere primeiro uma prévia D0 completa. Nenhuma captura foi gravada.', true);
      return;
    }
    const noDifferences = summarizeD0Comparison().noDifferences;
    for (const account of state.accounts?.accounts || []) {
      const queriedDate = pending.dateByAccount[account.customerId];
      if (!queriedDate || strictTodayInTimeZone(account.timeZone) !== queriedDate) {
        state.pendingD0Capture = null;
        state.d0Comparison = { ...state.d0Comparison, captureReady: false };
        syncButtonAvailability();
        renderD0Comparison();
        setMessage(`O dia local mudou para a conta ${account.name} desde a prévia. Gere uma nova prévia D0 antes de atualizar a base.`, true);
        return;
      }
    }
    startQueryDiagnostics(`Atualizar base D0 · ${pending.reports.length} conta(s)`, pending.reports.map(report => ({ name: report.accountName || report.customerId })));
    setQueryDiagnosticStage('Preparando atualização local');
    await yieldToBrowser();
    state.reportPending = true;
    syncButtonAvailability();
    d0SaveButton.textContent = 'Atualizando base D0…';
    const preparingRenderStartedAt = performance.now();
    renderReport();
    recordQueryDiagnosticMeasurement('Renderização antes da gravação', performance.now() - preparingRenderStartedAt);
    setQueryDiagnosticStage('Gravando captura e atualizando projeção local');
    await yieldToBrowser();
    let diagnosticStatus = 'complete';
    try {
      const saveStartedAt = performance.now();
      const result = await onSaveDailyCaptures(pending.reports, pending.queryDates, pending.queryStartDates, {});
      refreshCaptureHistory(result.base);
      recordCaptureStorageTimings(result.timings);
      recordQueryDiagnosticMeasurement('Gravação local da captura D0', performance.now() - saveStartedAt);
      let finalUrlCacheNote = '';
      try {
        const cacheResult = await syncGoogleAdsFinalUrlHostCache(pending.reports);
        if (cacheResult.failures.length) finalUrlCacheNote = ` O cache de destinos finais falhou para ${cacheResult.failures.length} conta(s); a captura D0 foi salva. ${cacheResult.failures.slice(0, 2).join(' · ')}`;
        else if (cacheResult.refreshedAccounts.length) finalUrlCacheNote = ` Destinos finais atualizados para ${cacheResult.refreshedAccounts.length} conta(s); o cache fica válido por 24 horas.`;
      } catch (error) { finalUrlCacheNote = ` O cache de destinos finais não foi atualizado; a captura D0 foi salva. ${String(error?.message || '').slice(0, 220)}`; }
      const savedAtUtc = new Date().toISOString();
      state.pendingD0Capture = null;
      state.d0Comparison = { ...state.d0Comparison, captureReady: false, savedAtUtc };
      const scopeNote = pending.activeCampaignsOnly
        ? 'A comparação mostra somente campanhas ENABLED; a captura completa preserva também as outras campanhas.'
        : 'A captura completa inclui as campanhas retornadas e os zeros confirmados pelo inventário.';
      const saveLabel = noDifferences ? 'Execução D0 registrada sem diferenças' : 'D0 salvo';
      setMessage(`${saveLabel}: ${result.savedCaptures} conta(s), ${result.savedRows} linha(s), data local de cada conta. ${scopeNote} O Diário MCC foi preservado.${finalUrlCacheNote}`);
    } catch (error) {
      diagnosticStatus = 'failed';
      setMessage(error.message || 'Não foi possível atualizar a base D0. A prévia continua disponível para tentar novamente.', true);
    } finally {
      state.reportPending = false;
      d0SaveButton.textContent = 'Atualizar base';
      syncButtonAvailability();
      setQueryDiagnosticStage('Renderizando confirmação da atualização');
      await yieldToBrowser();
      const renderStartedAt = performance.now();
      renderD0Comparison();
      renderReport();
      recordQueryDiagnosticMeasurement('Renderização final da atualização D0', performance.now() - renderStartedAt);
      finishQueryDiagnostics(diagnosticStatus);
    }
  }

  async function previewPendingD1Closure({ activeCampaignsOnly = false } = {}) {
    if (!state.accounts) {
      const loaded = await loadAccounts();
      if (!loaded) return;
    }
    if (state.accounts?.warningCount) {
      setMessage(`A lista de MCCs tem ${state.accounts.warningCount} aviso(s). Atualize e confira as contas antes de preparar um fechamento completo.`, true);
      return;
    }
    const accounts = state.accounts?.accounts || [];
    if (!accounts.length) {
      setMessage('Nenhuma conta cliente conectada foi encontrada. Atualize o diretório em Integrações → Configurações globais e tente de novo.', true);
      return;
    }
    state.closeoutRunning = true;
    state.closeoutQueryMode = activeCampaignsOnly ? 'active' : 'all';
    syncButtonAvailability();
    try {
      await runCurrentDayFeed({ previewOnly: true, accountsOverride: accounts, closeoutMode: true, activeCampaignsOnly });
    } finally {
      state.closeoutRunning = false;
      syncButtonAvailability();
    }
  }

  async function savePendingD1Closure() {
    const pending = state.pendingClosure;
    if (!pending || typeof onSaveDailyCaptures !== 'function') {
      setMessage('Gere primeiro a prévia completa de D−1. Nenhuma captura foi gravada.', true);
      return;
    }
    const currentD1 = previousDate(strictTodayInTimeZone('America/Sao_Paulo'));
    if (pending.date !== currentD1) {
      state.pendingClosure = null;
      syncButtonAvailability();
      setMessage(`A prévia era de ${pending.date}, mas D−1 em São Paulo agora é ${currentD1}. Gere uma nova prévia antes de atualizar a base.`, true);
      return;
    }
    startQueryDiagnostics(`Atualizar base D−1 · ${pending.reports.length} conta(s)`, pending.reports.map(report => ({ name: report.accountName || report.customerId })));
    setQueryDiagnosticStage('Preparando atualização D−1');
    await yieldToBrowser();
    state.reportPending = true;
    syncButtonAvailability();
    closeoutSaveButton.textContent = 'Atualizando base…';
    const preparingRenderStartedAt = performance.now();
    renderReport();
    recordQueryDiagnosticMeasurement('Renderização antes da gravação', performance.now() - preparingRenderStartedAt);
    setQueryDiagnosticStage('Gravando captura e atualizando projeção local');
    await yieldToBrowser();
    let diagnosticStatus = 'complete';
    try {
      const saveStartedAt = performance.now();
      const result = await onSaveDailyCaptures(pending.reports, pending.queryDates, pending.queryStartDates, { businessDayCapture: true, activeCampaignsOnly: pending.activeCampaignsOnly === true });
      refreshCaptureHistory(result.base);
      recordCaptureStorageTimings(result.timings);
      recordQueryDiagnosticMeasurement('Gravação local da captura D−1', performance.now() - saveStartedAt);
      let finalUrlCacheNote = '';
      try {
        const cacheResult = await syncGoogleAdsFinalUrlHostCache(pending.reports);
        if (cacheResult.failures.length) finalUrlCacheNote = ` O cache de destinos finais falhou para ${cacheResult.failures.length} conta(s); a captura D−1 foi salva. ${cacheResult.failures.slice(0, 2).join(' · ')}`;
        else if (cacheResult.refreshedAccounts.length) finalUrlCacheNote = ` Destinos finais atualizados para ${cacheResult.refreshedAccounts.length} conta(s); o cache fica válido por 24 horas.`;
      } catch (error) { finalUrlCacheNote = ` O cache de destinos finais não foi atualizado; a captura D−1 foi salva. ${String(error?.message || '').slice(0, 220)}`; }
      state.closeoutSavedAt = new Date().toISOString();
      state.pendingClosure = null;
      state.d0Comparison = null;
      d0ComparisonArea.hidden = true;
      d0ComparisonArea.innerHTML = '';
      state.dailyMode = 'normalized-preview-saved';
      const sourceNote = 'A fonte operacional deste perfil é Google Ads API.';
      const scopeNote = pending.activeCampaignsOnly ? 'Somente campanhas ENABLED no momento da consulta foram atualizadas; zeros foram incluídos após confirmar consulta e inventário completos, e os dados anteriores das demais foram preservados.' : 'Todas as campanhas foram consultadas.';
      setMessage(`Fechamento D−1 de ${pending.date} salvo para ${result.savedCaptures} conta(s). ${scopeNote} ${sourceNote} O Diário MCC foi preservado.${finalUrlCacheNote}`);
    } catch (error) {
      diagnosticStatus = 'failed';
      setMessage(error.message || 'Não foi possível atualizar a base com o fechamento D−1. A prévia continua disponível para tentar novamente.', true);
    } finally {
      state.reportPending = false;
      closeoutSaveButton.textContent = 'Atualizar base';
      updateCloseoutDateLabel();
      syncButtonAvailability();
      setQueryDiagnosticStage('Renderizando confirmação da atualização D−1');
      await yieldToBrowser();
      const renderStartedAt = performance.now();
      renderReport();
      recordQueryDiagnosticMeasurement('Renderização final da atualização D−1', performance.now() - renderStartedAt);
      finishQueryDiagnostics(diagnosticStatus);
    }
  }

  async function feedAllConnectedAccounts() {
    if (!state.accounts) {
      const loaded = await loadAccounts();
      if (!loaded) return;
    }
    if (state.accounts?.warningCount) {
      setMessage(`A lista local tem ${state.accounts.warningCount} aviso(s) de acesso. Não iniciei a captura em lote para evitar apresentar um conjunto incompleto como se cobrisse todas as contas. Atualize a lista e confira o resultado antes de tentar novamente.`, true);
      return;
    }
    const accounts = state.accounts?.accounts || [];
    if (!accounts.length) {
      setMessage('A lista guardada não tem contas cliente para capturar. Atualize o diretório e confira o acesso às MCCs.', true);
      return;
    }
    await runCurrentDayFeed({ accountsOverride: accounts });
  }

  reportArea.addEventListener('click', event => {
    const button = event.target.closest('[data-google-ads-load-more]');
    if (!button) return;
    const kind = button.dataset.googleAdsLoadMore;
    if (kind === 'capture-diff-all' || kind === 'capture-metrics-all') {
      const current = state.reportPageLimits.get(kind) || GOOGLE_ADS_INITIAL_RENDER_ROWS;
      state.reportPageLimits.set(kind, current + GOOGLE_ADS_RENDER_PAGE_SIZE);
      renderReport();
      return;
    }
    const customerId = button.dataset.customerId;
    if (!kind || !/^\d{10}$/.test(customerId || '')) return;
    const key = `${kind}:${customerId}`;
    const current = state.reportPageLimits.get(key) || GOOGLE_ADS_INITIAL_RENDER_ROWS;
    state.reportPageLimits.set(key, current + GOOGLE_ADS_RENDER_PAGE_SIZE);
    renderReport();
  });
  searchTermsButton.addEventListener('click', runSearchTermsReport);
  trackingAuditButton.addEventListener('click', runTrackingAudit);
  searchTermsArea.addEventListener('click', event => {
    const button = event.target.closest('[data-google-ads-search-terms-more]');
    if (!button || state.searchTermsPending) return;
    state.searchTermsVisibleCount += GOOGLE_ADS_SEARCH_TERMS_PAGE_SIZE;
    renderSearchTermsResults();
  });
  d0ComparisonArea.addEventListener('click', event => {
    const button = event.target.closest('[data-google-ads-d0-load-more]');
    if (!button || !state.d0Comparison || state.d0Comparison.pending) return;
    state.d0ComparisonPageLimit += GOOGLE_ADS_RENDER_PAGE_SIZE;
    renderD0Comparison();
  });
  queryDiagnosticsArea.addEventListener('click', event => {
    const button = event.target.closest('[data-google-ads-diagnostics-close]');
    if (!button) return;
    state.queryDiagnosticsDismissed = true;
    queryDiagnosticsArea.hidden = true;
  });
  reportArea.addEventListener('toggle', event => {
    const details = event.target;
    if (details?.matches?.('[data-google-ads-operational-diff]')) {
      if (details.open && !state.operationalDiffOpen) {
        state.operationalDiffOpen = true;
        renderReport();
      } else if (!details.open) state.operationalDiffOpen = false;
      return;
    }
    if (!details?.matches?.('[data-google-ads-preview-details]') || !details.open || state.capturePreviewDetailsOpen) return;
    state.capturePreviewDetailsOpen = true;
    renderReport();
  }, true);
  closeoutPreviewButton.addEventListener('click', () => previewPendingD1Closure());
  closeoutActivePreviewButton.addEventListener('click', () => previewPendingD1Closure({ activeCampaignsOnly: true }));
  closeoutSaveButton.addEventListener('click', savePendingD1Closure);
  d0AllPreviewButton.addEventListener('click', () => {
    autoUpdateDialog.close();
    void previewCurrentD0();
  });
  d0ActivePreviewButton.addEventListener('click', () => {
    autoUpdateDialog.close();
    void previewCurrentD0({ activeCampaignsOnly: true });
  });
  d0SaveButton.addEventListener('click', savePendingD0Capture);
  window.addEventListener(GOOGLE_ADS_ACCOUNTS_DIRECTORY_UPDATED_EVENT, event => {
    if (!root.isConnected || !event.detail?.accounts) return;
    state.accounts = event.detail.accounts;
    state.tokenReady = Boolean(readTrackingHubToken().token);
    clearReports();
    updateManagerOptions();
    syncButtonAvailability();
    renderReport();
  });
  document.addEventListener('google-ads-capture-history-updated', event => {
    if (!root.isConnected || !Array.isArray(event.detail?.history)) return;
    refreshCaptureHistory({ google_ads_api_change_history: event.detail.history });
    void refreshHistoryFinalHosts();
  });
  window.addEventListener('google-ads-final-url-host-cache-updated', () => { if (root.isConnected) void refreshHistoryFinalHosts(); });
  window.addEventListener('storage', event => {
    if (!root.isConnected || event.key !== 'hub:campaign-delivery:records:v1') return;
    refreshCaptureHistory();
  });
  window.addEventListener('pageshow', () => {
    if (root.isConnected) refreshCaptureHistory();
  });
  renderAutoUpdateStatus();
  updateCloseoutDateLabel();
  syncButtonAvailability();
  reportButton.addEventListener('click', runReport);
  dailyReportButton.addEventListener('click', runDailyReport);
  feedTodayButton.addEventListener('click', () => runCurrentDayFeed());
  feedAllAccountsButton.addEventListener('click', feedAllConnectedAccounts);
  normalizedPreviewButton.addEventListener('click', () => runCurrentDayFeed({ previewOnly: true }));
  captureWindowSelect.addEventListener('change', () => {
    const nextWindowValue = captureWindowSelect.value;
    const nextWindowDays = nextWindowValue === 'yesterday' ? 'yesterday' : Number(nextWindowValue);
    if (nextWindowDays !== 'yesterday' && ![1, 2, 7].includes(nextWindowDays)) {
      captureWindowSelect.value = String(state.captureWindowDays);
      return;
    }
    state.captureWindowDays = nextWindowDays;
    updateCaptureWindowLabels();
    clearReports();
    renderReport();
    setMessage(`Período ajustado para ${captureWindowLabel(nextWindowDays).toLowerCase()}. Nenhuma consulta ou alteração foi feita.`);
  });
  last7DaysButton.addEventListener('click', () => {
    const range = defaultDates();
    state.dateFrom = range.dateFrom;
    state.dateTo = range.dateTo;
    dateFromInput.value = range.dateFrom;
    dateToInput.value = range.dateTo;
    clearReports();
    renderReport();
    setMessage('Período ajustado para os últimos 7 dias fechados. Clique em Prévia diária para comparar para consultar a API e comparar os dias MCC disponíveis.');
  });
  settingsButton.addEventListener('click', () => onOpenSettings());
  managerSelect.addEventListener('change', () => {
    state.selectedManagerKey = managerSelect.value;
    updateAccountOptions({ selectAll: true });
    clearReports();
    state.trackingAuditReports = null;
    state.trackingAuditFailures = [];
    state.trackingAuditCompletedAt = '';
    renderTrackingAudit();
    syncButtonAvailability();
    renderReport();
  });
  accountOptions.addEventListener('change', event => {
    const input = event.target.closest('input[type="checkbox"]');
    if (!input) return;
    if (input.checked) state.selectedCustomerIds.add(input.value);
    else state.selectedCustomerIds.delete(input.value);
    clearReports();
    state.trackingAuditReports = null;
    state.trackingAuditFailures = [];
    state.trackingAuditCompletedAt = '';
    renderTrackingAudit();
    updateAccountOptions();
    syncButtonAvailability();
    renderReport();
  });
  selectAllAccountsButton.addEventListener('click', () => {
    updateAccountOptions({ selectAll: true });
    clearReports();
    state.trackingAuditReports = null;
    state.trackingAuditFailures = [];
    state.trackingAuditCompletedAt = '';
    renderTrackingAudit();
    syncButtonAvailability();
    renderReport();
  });
  clearAccountsButton.addEventListener('click', () => {
    state.selectedCustomerIds = new Set();
    updateAccountOptions();
    clearReports();
    state.trackingAuditReports = null;
    state.trackingAuditFailures = [];
    state.trackingAuditCompletedAt = '';
    renderTrackingAudit();
    syncButtonAvailability();
    renderReport();
  });
  dateFromInput.addEventListener('change', () => { state.dateFrom = dateFromInput.value; clearReports(); renderReport(); });
  dateToInput.addEventListener('change', () => { state.dateTo = dateToInput.value; clearReports(); renderReport(); });

  renderCaptureHistory();
  if (state.accounts) updateManagerOptions();
  if (!state.tokenReady) {
    setMessage('O token compartilhado do Hub não está configurado neste navegador.', true);
  } else if (cachedDirectory) {
    setMessage(`Diretório local recuperado: ${state.accounts.managers.filter(manager => manager.customerId != null).length} MCC(s) e ${state.accounts.accounts.length} conta(s). Não foi feita uma nova consulta de acesso.`);
  }
  syncButtonAvailability();
  const controller = { loadAccounts, runReport, runSearchTermsReport, runDailyReport, previewCurrentD0, savePendingD0Capture, renderReport, refreshCaptureHistory, openCaptureHistorySnapshot, feedAllConnectedAccounts };
  mountedRoots.set(root, controller);
  return controller;
}
