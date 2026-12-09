export const AUTO_PAUSE_CACHE_KEY = 'hub:google-ads:auto-pause-server-evaluation-inputs:v1';
export const AUTO_PAUSE_RECEIVED_KEY = 'hub:google-ads:auto-pause-server-received-snapshots:v1';

export const AUTO_PAUSE_CONFIRMED_CACHE_RETENTION_MS = 24 * 60 * 60 * 1000;

export function cleanConfirmedAutoPauseCache(storage, { now = Date.now() } = {}) {
  if (!storage || typeof storage.getItem !== 'function' || typeof storage.setItem !== 'function') throw new Error('Armazenamento local indisponível; nenhum dado foi removido.');
  const raw = storage.getItem(AUTO_PAUSE_CACHE_KEY);
  if (raw === null) return { removed: 0, characters: 0 };
  let cache, received, receiptRaw;
  try {
    cache = JSON.parse(raw);
    receiptRaw = storage.getItem(AUTO_PAUSE_RECEIVED_KEY);
    if (receiptRaw === null) throw new Error('confirmações ausentes');
    received = JSON.parse(receiptRaw);
  } catch { throw new Error('Não foi possível ler os dados e as confirmações; nenhum dado foi removido.'); }
  if (!cache || typeof cache !== 'object' || Array.isArray(cache) || !Array.isArray(received)
      || received.some(id => typeof id !== 'string' || !id.trim())
      || Object.values(cache).some(v => !v || typeof v !== 'object' || Array.isArray(v))) {
    throw new Error('Dados ou confirmações inválidos; nenhum dado foi removido.');
  }
  const dated = Object.entries(cache).map(([id, v]) => ({id, time: Date.parse(v.generatedAtUtc)}))
    .filter(row => Number.isFinite(row.time)).sort((a,b) => b.time-a.time || a.id.localeCompare(b.id));
  const keep = new Set(dated.slice(0,2).map(row => row.id));
  const confirmed = new Set(received);
  if (!Number.isFinite(now)) throw new Error('Horário de referência inválido; nenhum dado foi removido.');
  const cutoff = now - AUTO_PAUSE_CONFIRMED_CACHE_RETENTION_MS;
  const remove = new Set(dated.filter(row => confirmed.has(row.id) && (!keep.has(row.id) || row.time < cutoff)).map(row => row.id));
  if (!remove.size) return { removed: 0, characters: 0 };
  const next = JSON.stringify(Object.fromEntries(Object.entries(cache).filter(([id]) => !remove.has(id))));
  if (storage.getItem(AUTO_PAUSE_CACHE_KEY) !== raw || storage.getItem(AUTO_PAUSE_RECEIVED_KEY) !== receiptRaw) {
    throw new Error('Os dados mudaram durante a limpeza; tente novamente. Nenhum dado foi removido.');
  }
  try { storage.setItem(AUTO_PAUSE_CACHE_KEY, next); }
  catch { throw new Error('Não foi possível salvar a limpeza; nenhum dado foi removido.'); }
  return { removed: remove.size, characters: Math.max(0,raw.length-next.length) };
}
