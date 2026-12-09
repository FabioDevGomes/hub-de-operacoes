import { requestGoogleAdsEndpoint } from './google-ads-http-client.mjs?v=6';
import { GOOGLE_ADS_READONLY_ENDPOINT } from './google-ads-service.mjs?v=17';
import { loadGoogleAdsAccountsCache } from './google-ads-accounts-cache.mjs?v=4';

export const RECOMMENDATIONS_KEY = 'hub.google-ads-recommendations:v1';
export const RECOMMENDATIONS_INTERVAL_KEY = 'hub.google-ads-recommendations:interval:v1';
export const RECOMMENDATIONS_EVENT = 'hub-google-ads-recommendations-updated';
const LOCK = 'hub-google-ads-recommendations-v1';
const MAX_ROWS = 10000;
export const INACTIVE_RECOMMENDATION_RETENTION_MS = 2 * 24 * 60 * 60 * 1000;

export function retainRecentInactiveRecommendations(rows, now = Date.now()) {
  if (!Array.isArray(rows) || !Number.isFinite(now)) throw new Error('Dados de retenção inválidos.');
  return rows.filter(row => {
    if (row?.active !== false) return true;
    const lastSeen = Date.parse(row.lastSeen || '');
    return !Number.isFinite(lastSeen) || lastSeen > now - INACTIVE_RECOMMENDATION_RETENTION_MS;
  });
}

export function readInterval(storage = localStorage) {
  const value = Number(storage.getItem(RECOMMENDATIONS_INTERVAL_KEY));
  return Number.isSafeInteger(value) && value >= 1 && value <= 10080 ? value : 150;
}
export function saveInterval(value, storage = localStorage) {
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 1 || n > 10080) return false;
  try { storage.setItem(RECOMMENDATIONS_INTERVAL_KEY, String(n)); document.dispatchEvent(new Event(RECOMMENDATIONS_EVENT)); return true; } catch { return false; }
}
export function readRecommendations(storage = localStorage) {
  try {
    const data = JSON.parse(storage.getItem(RECOMMENDATIONS_KEY) || 'null');
    if (data?.version === 1 && Array.isArray(data.rows) && data.rows.length <= MAX_ROWS) return data;
  } catch { /* preserve unreadable data; do not overwrite it automatically */ }
  return null;
}
export function mergeAccountRows(existing, account, rows, at) {
  const accountId = String(account.customerId);
  const next = existing.map(row => row.customerId === accountId ? { ...row, active: false } : row);
  const indexes = new Map(next.map((row, i) => [`${row.customerId}:${row.resourceName}`, i]));
  for (const item of rows) {
    const rec = item?.recommendation;
    if (!rec || typeof rec.resourceName !== 'string' || !rec.resourceName.startsWith(`customers/${accountId}/recommendations/`) || typeof rec.type !== 'string' || rec.dismissed === true) throw new Error('Resposta de recomendações inválida.');
    const key = `${accountId}:${rec.resourceName}`, index = indexes.get(key);
    const row = { customerId: accountId, accountName: String(account.name || accountId), resourceName: rec.resourceName, type: rec.type, campaignName: String(item.campaign?.name || ''), campaign: String(rec.campaign || ''), firstSeen: index === undefined ? at : next[index].firstSeen, lastSeen: at, active: true };
    if (index === undefined) { indexes.set(key, next.length); next.push(row); } else next[index] = row;
  }
  if (next.length > MAX_ROWS) throw new Error('Limite de histórico atingido.');
  return next;
}
async function fetchAccount(account) {
  const customer = String(account.customerId), manager = account.managerCustomerId == null ? null : String(account.managerCustomerId);
  if (!/^\d{10}$/.test(customer) || (manager !== null && !/^\d{10}$/.test(manager))) throw new Error('Conta inválida.');
  const response = await requestGoogleAdsEndpoint(GOOGLE_ADS_READONLY_ENDPOINT, 'recommendations', { customer_id: customer, manager_customer_id: manager });
  if (response?.ok !== true || response.operation !== 'recommendations' || response.complete !== true || response.customer_id !== customer || (response.manager_customer_id || null) !== manager || !Array.isArray(response.rows) || response.rows.length > MAX_ROWS) throw new Error('Resposta incompleta.');
  return response.rows;
}
export function startRecommendationsUpdater({ getSourceMode, isAutomaticEnabled }) {
  let busy = false;
  async function tick() {
    if (busy || getSourceMode() !== 'api' || !isAutomaticEnabled() || !navigator.locks?.request) return;
    busy = true;
    try {
      await navigator.locks.request(LOCK, { ifAvailable: true }, async lock => {
        if (!lock || getSourceMode() !== 'api' || !isAutomaticEnabled()) return;
        const raw = localStorage.getItem(RECOMMENDATIONS_KEY), saved = readRecommendations();
        if (raw && !saved) return;
        const data = saved || { version: 1, rows: [], lastAttempt: '', lastComplete: '', message: '' };
        if (data.lastAttempt && Date.now() - Date.parse(data.lastAttempt) < readInterval() * 60000) return;
        const directory = loadGoogleAdsAccountsCache();
        const accounts = directory?.accounts?.accounts;
        if (!accounts?.length || directory.accounts.warningCount > 0) return;
        const at = new Date().toISOString();
        data.lastAttempt = at; data.message = 'Consulta em andamento.';
        localStorage.setItem(RECOMMENDATIONS_KEY, JSON.stringify(data));
        document.dispatchEvent(new Event(RECOMMENDATIONS_EVENT));
        let failed = 0;
        for (const account of accounts) {
          try { const rows = await fetchAccount(account); data.rows = mergeAccountRows(data.rows, account, rows, new Date().toISOString()); }
          catch { failed++; }
        }
        data.message = failed ? `Consulta parcial: ${failed} conta(s) com falha; histórico anterior preservado.` : `Consulta concluída: ${accounts.length} conta(s).`;
        if (!failed) {
          data.lastComplete = new Date().toISOString();
          data.rows = retainRecentInactiveRecommendations(data.rows, Date.parse(data.lastComplete));
        }
        localStorage.setItem(RECOMMENDATIONS_KEY, JSON.stringify(data));
        document.dispatchEvent(new Event(RECOMMENDATIONS_EVENT));
      });
    } catch (error) { console.error('Consulta de recomendações indisponível.', error); }
    finally { busy = false; }
  }
  setInterval(tick, 60000);
  document.addEventListener('google-ads-source-mode-changed', tick);
  globalThis.addEventListener('storage', event => { if ([RECOMMENDATIONS_INTERVAL_KEY, 'hub.google-ads-auto-update:enabled:v1'].includes(event.key)) void tick(); });
  void tick();
  return { wake: tick };
}
