const KEY = 'hub:presell-agent-review:v1';
function read(storage) {
  let records;
  try { records = JSON.parse(storage.getItem(KEY) || '[]'); } catch { throw new Error('Não foi possível ler as revisões pendentes.'); }
  if (!Array.isArray(records) || records.some(item => !item || typeof item.id !== 'string' || !Array.isArray(item.targets))) throw new Error('O histórico de revisões tem formato desconhecido.');
  return records;
}
export function listAgentReviews(storage = localStorage) { return read(storage); }
export function saveAgentReview({ product, campaignDeliveryId, targets, resumo, fdpNumero, verificacao, trackingSetup, presellType }, { storage = localStorage, makeId = () => crypto.randomUUID() } = {}) {
  const records = read(storage), id = String(makeId());
  if (!id || records.some(item => item.id === id) || !product || !campaignDeliveryId || !Array.isArray(targets) || !targets.length || targets.some(target => target?.ready !== true)) throw new Error('Não foi possível registrar as páginas para revisão.');
  const record = { id, product, campaignDeliveryId, ...(presellType ? {presellType} : {}), targets, status: 'pending', createdAtUtc: new Date().toISOString() };
  if (verificacao && typeof verificacao === 'object') record.verificacao = verificacao;
  if (trackingSetup && ['gurumedia','clickbank'].includes(trackingSetup.platform)) record.trackingSetup = {platform:trackingSetup.platform};
  if (typeof resumo === 'string' && resumo.trim()) record.resumo = resumo.trim();
  if (Number.isInteger(fdpNumero) && fdpNumero > 0) record.fdpNumero = fdpNumero;
  storage.setItem(KEY, JSON.stringify([...records, record]));
  return record;
}
export function markAgentReviewQueued(id, jobId, { storage = localStorage } = {}) {
  const records = read(storage), index = records.findIndex(item => item.id === id);
  if (index < 0 || records[index].status !== 'pending' || !jobId) throw new Error('Revisão pendente não encontrada.');
  records[index] = { ...records[index], status: 'queued', jobId, reviewedAtUtc: new Date().toISOString() };
  storage.setItem(KEY, JSON.stringify(records));
}

export function addAgentReviewSummary(id, resumo, fdpNumero, { storage = localStorage } = {}) {
  const records = read(storage), index = records.findIndex(item => item.id === id);
  if (index < 0) throw new Error('Revisão não encontrada.');
  if (!records[index].resumo && typeof resumo === 'string' && resumo.trim()) {
    records[index] = { ...records[index], resumo: resumo.trim(), ...(Number.isInteger(fdpNumero) && fdpNumero > 0 ? { fdpNumero } : {}) };
    storage.setItem(KEY, JSON.stringify(records));
  }
}
