import { fetchTrackingSalesPage } from './tracking-service.mjs?v=23';
import { readTrackingHubToken } from './tracking-token-storage.mjs?v=1';
import { readTrackingSalesSnapshot, replaceTrackingSalesSnapshot } from './tracking-sales-storage.mjs?v=7';
import { TRACKING_SALES_MAX_SYNC_PAGES, TRACKING_SALES_MAX_SYNC_RECORDS } from './tracking-sales-domain.mjs?v=5';

export const CLICKBANK_PAUSE_SYNC_INTERVAL_MS = 120000;
export async function syncClickBankPauseSales({ token, fetchPage = fetchTrackingSalesPage, save = replaceTrackingSalesSnapshot } = {}) {
  if (!token) return { status: 'no-token' };
  let afterId = '0', snapshotMaxId = null, generatedAtUtc = '', complete = true, hasMore = true, pages = 0;
  const sales = [], ids = new Set();
  while (hasMore) {
    if (++pages > TRACKING_SALES_MAX_SYNC_PAGES) throw new Error('A sincronização de vendas ultrapassou o limite de páginas.');
    const page = await fetchPage(token, { afterId, snapshotMaxId });
    if (snapshotMaxId === null) { snapshotMaxId = page.snapshotMaxId; generatedAtUtc = page.generatedAtUtc; }
    else if (page.snapshotMaxId !== snapshotMaxId) throw new Error('O snapshot de vendas mudou durante a consulta.');
    if (page.schemaVersion !== 4) complete = false;
    for (const sale of page.sales) {
      if (ids.has(sale.transactionId)) throw new Error('A consulta repetiu uma venda.');
      ids.add(sale.transactionId); sales.push(sale);
    }
    if (sales.length > TRACKING_SALES_MAX_SYNC_RECORDS) throw new Error('A sincronização de vendas ultrapassou o limite de registros.');
    afterId = page.nextAfterId; hasMore = page.hasMore;
  }
  await save(sales, { snapshotMaxId, generatedAtUtc, campaignAttributionComplete: complete });
  return { status: 'saved', count: sales.length };
}

export function startClickBankPauseAutoSync({ locks = globalThis.navigator?.locks, readToken = readTrackingHubToken, readCache = readTrackingSalesSnapshot, sync = syncClickBankPauseSales, schedule = globalThis.setTimeout?.bind(globalThis), now = Date.now, onError = error => console.warn('Atualização automática das vendas ClickBank indisponível.', error) } = {}) {
  if (!locks?.request || !schedule) return { stop() {} };
  let stopped = false, timer = null;
  async function run() {
    if (stopped) return;
    try {
      await locks.request('hub:clickbank-pause-sales-sync', { ifAvailable: true }, async lock => {
        if (!lock || stopped) return;
        const token = readToken()?.token;
        if (!token) return;
        const previous = await readCache();
        const syncedAt = Date.parse(previous?.metadata?.lastSyncedAtUtc || '');
        if (Number.isFinite(syncedAt) && now() - syncedAt >= 0 && now() - syncedAt < CLICKBANK_PAUSE_SYNC_INTERVAL_MS - 10000) return;
        await sync({ token });
      });
    } catch (error) { onError(error); }
    if (!stopped) timer = schedule(run, CLICKBANK_PAUSE_SYNC_INTERVAL_MS);
  }
  void run();
  return { stop() { stopped = true; if (timer !== null) globalThis.clearTimeout?.(timer); } };
}
