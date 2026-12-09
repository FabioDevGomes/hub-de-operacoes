import {googleAdsCampaignBatchFinalUrlIndex} from '../google-ads/google-ads-campaign-batch-final-urls.mjs';
const DB = 'hub-imagens-leilao', STORE = 'captures';
export function relatedAuctionCampaigns(current, candidates, batches, productKey) {
  const digits = value => String(value || '').replace(/\D/g, '');
  const account = digits(current?.accountId);
  if (!account || !productKey) return [current].filter(Boolean);
  const items = (batches || []).flatMap(batch => batch.campaigns || []);
  const urls = googleAdsCampaignBatchFinalUrlIndex({batches: batches || []});
  const hostname = candidate => {
    const ids = new Set(items.filter(item => digits(item.customerId) === account && String(item.campaignName || '').trim() === candidate.campaignName).map(item => String(item.campaignId || '')).filter(Boolean));
    if (ids.size !== 1) return '';
    try { return new URL(urls.get(`${account}:${[...ids][0]}`)).hostname.toLowerCase(); } catch { return ''; }
  };
  const host = hostname(current);
  if (!host) return [current];
  return [current, ...(candidates || []).filter(candidate => digits(candidate.accountId) === account && candidate.productKey === productKey && hostname(candidate) === host)].filter(Boolean);
}
export function campaignKey(c) { return c?.campaignId && c?.accountId && c?.campaignName ? JSON.stringify(c.imageKind === 'trends' ? ['trends', c.accountId, c.campaignId, c.campaignName] : [c.accountId, c.campaignId, c.campaignName]) : ''; }
export function relatedImageCampaigns(current, candidates, batches, action, productKey) {
  const digits = value => String(value || '').replace(/\D/g, '');
  const matches = (batches || []).filter(batch => (batch.campaigns || []).some(item => digits(item.customerId) === digits(action?.customerId) && String(item.campaignId || '') === String(action?.campaignId || '') && digits(item.managerCustomerId) === digits(action?.managerCustomerId)));
  if (matches.length > 1) return [current];
  const related = matches.length === 1 ? (candidates || []).filter(candidate => matches[0].campaigns.some(item => digits(item.customerId) === digits(candidate.accountId) && String(item.campaignName || '').trim() === candidate.campaignName)) : (productKey ? (candidates || []).filter(candidate => candidate.productKey === productKey) : []);
  return [current, ...related].filter(Boolean);
}
export function openImageDb(indexedDB) { return new Promise((resolve, reject) => { const req = indexedDB.open(DB, 1); req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'id' }); }; req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); }); }
export async function saveImage(indexedDB, c, blob) {
  const scope = campaignKey(c);
  if (!scope) throw Error('Campanha ou conta indisponível.');
  if (!blob?.type?.startsWith('image/')) throw Error('A área de transferência não contém imagem.');
  const db = await openImageDb(indexedDB);
  try { await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite'), store = tx.objectStore(STORE), req = store.openCursor(), records = [];
    req.onsuccess = () => { const cursor = req.result; if (cursor) { if (cursor.value.scope === scope) records.push(cursor.value); cursor.continue(); return; }
      const now = Date.now();
      const newest = records.reduce((max, record) => Math.max(max, Number.isFinite(record.at) ? record.at : 0), 0);
      const at = Math.max(now, newest + 1);
      store.add({ id: crypto.randomUUID(), scope, at, blob });
      records.sort((a, b) => (b.at || 0) - (a.at || 0));
      for (const old of records.slice(1)) store.delete(old.id);
    };
    tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error);
  }); } finally { db.close(); }
}
export async function recentImages(indexedDB, c) {
  const scope = campaignKey(c); if (!scope) return [];
  const scopes = new Set([scope, ...(Array.isArray(c.relatedCampaigns) ? c.relatedCampaigns.map(item => campaignKey({ ...item, imageKind: c.imageKind })) : [])].filter(Boolean));
  const db = await openImageDb(indexedDB);
  try { return await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly'), req = tx.objectStore(STORE).openCursor(), records = [];
    req.onsuccess = () => { const cursor = req.result; if (!cursor) return; if (scopes.has(cursor.value.scope)) records.push(cursor.value); cursor.continue(); };
    tx.oncomplete = () => resolve(records.sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 2));
    tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error);
  }); } finally { db.close(); }
}
export async function latestImage(indexedDB, c) { return (await recentImages(indexedDB, c))[0] || null; }
const displayDate = at => Number.isFinite(at) && at > 0 ? new Date(at).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : 'Data indisponível';
export function mountAuctionImage({ root, getCurrent, getPresentationCurrent=getCurrent, window }) {
  const button = root.querySelector('[data-auction-image-paste]'), img = root.querySelector('[data-auction-image-preview]'), status = root.querySelector('[data-auction-image-status]'), date = root.querySelector('[data-auction-image-date]'), expand = root.querySelector('[data-auction-image-expand]'), dialog = root.querySelector('[data-auction-image-dialog]'), large = root.querySelector('[data-auction-image-large]'), largeDate = root.querySelector('[data-auction-image-large-date]'), older = root.querySelector('[data-auction-image-older]'), olderDate = root.querySelector('[data-auction-image-older-date]'), olderSection = root.querySelector('[data-auction-image-older-section]'), close = root.querySelector('[data-auction-image-close]');
  let token = 0, urls = [], records = [];
  const clearUrls = () => { urls.forEach(url => window.URL.revokeObjectURL(url)); urls = []; };
  async function render() {
    const version = ++token, current = getPresentationCurrent(), scope = campaignKey(current);
    if (dialog?.open) dialog.close(); large?.removeAttribute('src'); older?.removeAttribute('src'); if (olderSection) olderSection.hidden = true;
    if (expand) expand.disabled = true; clearUrls(); records = []; img.hidden = true; img.removeAttribute('src'); if (date) date.textContent = '';
    status.textContent = scope ? 'Carregando imagem…' : 'Campanha ou conta indisponível.'; button.disabled = !scope; if (!scope) return;
    try {
      const found = await recentImages(window.indexedDB, current); if (version !== token) return; records = found;
      if (records.length) { urls = records.map(record => window.URL.createObjectURL(record.blob)); img.src = urls[0]; img.hidden = false; if (expand) expand.disabled = false; if (date) date.textContent = 'Última colagem: ' + displayDate(records[0].at); status.textContent = ''; }
      else status.textContent = 'Nenhuma imagem salva para esta campanha.';
    } catch { if (version === token) status.textContent = 'Não foi possível carregar a imagem.'; }
  }
  async function paste() {
    const current = getCurrent(), scope = campaignKey(current); if (!scope) return;
    button.disabled = true; status.textContent = 'Lendo imagem…';
    try { if (!window.navigator.clipboard?.read) throw Error('Leitura da área de transferência indisponível.'); const items = await window.navigator.clipboard.read(); let blob = null; for (const item of items) { const type = item.types.find(t => t.startsWith('image/')); if (type) { blob = await item.getType(type); break; } } if (!blob) throw Error('Copie uma imagem antes de colar.'); await saveImage(window.indexedDB, current, blob); if (scope === campaignKey(getCurrent())) await render(); }
    catch (error) { if (scope === campaignKey(getCurrent())) status.textContent = error?.message || 'Não foi possível colar a imagem.'; }
    finally { button.disabled = !campaignKey(getCurrent()); }
  }
  const showLarge = () => { if (!urls.length || !dialog || !large) return; large.src = urls[0]; if (largeDate) largeDate.textContent = 'Colada em ' + displayDate(records[0].at); if (olderSection) olderSection.hidden = urls.length < 2; if (urls[1] && older) { older.src = urls[1]; if (olderDate) olderDate.textContent = 'Colada em ' + displayDate(records[1].at); } else older?.removeAttribute('src'); dialog.showModal(); };
  const closeLarge = () => dialog?.close();
  button.addEventListener('click', paste); expand?.addEventListener('click', showLarge); close?.addEventListener('click', closeLarge);
  return { render, dispose() { token++; button.removeEventListener('click', paste); expand?.removeEventListener('click', showLarge); close?.removeEventListener('click', closeLarge); if (dialog?.open) dialog.close(); large?.removeAttribute('src'); older?.removeAttribute('src'); clearUrls(); } };
}
