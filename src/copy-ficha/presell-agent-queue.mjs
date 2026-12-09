const JOBS_KEY = 'hub:presell-deploy-jobs:v1';

// Acrescenta um lote sem truncar ou substituir qualquer registro anterior.
export function queueAgentDeployJob({ product, campaignDeliveryId, targets, presellType }, { storage = globalThis.localStorage, dispatch = event => globalThis.dispatchEvent?.(event), makeId = () => crypto.randomUUID() } = {}) {
  if (!String(product || '').trim() || !String(campaignDeliveryId || '').trim() || !Array.isArray(targets) || !targets.length) throw new Error('Dados da entrega ou páginas ausentes.');
  if (presellType != null && !['popup', 'robusta'].includes(presellType)) throw new Error('Tipo de Pré-sell inválido.');
  let jobs;
  try { jobs = JSON.parse(storage.getItem(JOBS_KEY) || '[]'); } catch { throw new Error('O histórico de hospedagem não pôde ser lido; nenhum registro foi alterado.'); }
  if (!Array.isArray(jobs) || jobs.some(job => !job || typeof job !== 'object' || !Array.isArray(job.targets))) throw new Error('O histórico de hospedagem está em formato desconhecido; nenhum registro foi alterado.');
  const id = String(makeId());
  if (!id) throw new Error('Não foi possível gerar uma identificação única para a hospedagem.');
  const existing = jobs.find(job => job.id === id);
  if (existing) {
    const same = existing.pageSourceMode === 'agent' && existing.product === String(product).trim()
      && existing.campaignDeliveryId === String(campaignDeliveryId) && (existing.presellType || 'popup') === (presellType || 'popup') && existing.targets.length === targets.length
      && targets.every((target, index) => ['accountId', 'publicUrl', 'sourceDirectory', 'fingerprint'].every(key => String(existing.targets[index]?.[key] || '') === String(target?.[key] || '')));
    if (same) return existing;
    throw new Error('A identificação da hospedagem já pertence a outra preparação.');
  }
  const seen = new Set();
  const pages = targets.map((target, index) => {
    const accountId = String(target.accountId || '');
    let url;
    try { url = new URL(target.publicUrl); } catch { throw new Error('URL da página inválida.'); }
    if (!/^\d{10}$/.test(accountId) || seen.has(accountId) || target.ready !== true || !/^[0-9A-F]{64}$/.test(target.fingerprint || '') || url.protocol !== 'https:' || url.username || url.password || !target.sourceDirectory || !target.hpanelDomain) throw new Error('Página, conta ou domínio não estão preparados.');
    seen.add(accountId);
    return { ...target, id: accountId, pageNumber: index + 1, pageSourceMode: 'agent', reviewedPublicUrl: url.href, parentDomain: '', username: '', prefix: '', directory: '', status: 'pending', deploymentState: 'pending', deploymentHistory: [], hasPublished: false, error: '', planSummary: null, requireIndexHtml: true, includeProductImages: true };
  });
  const job = { id, product: String(product).trim(), campaignDeliveryId: String(campaignDeliveryId), ...(presellType ? {presellType} : {}), pageSourceMode: 'agent', createdAtUtc: new Date().toISOString(), status: 'pending', targets: pages };
  storage.setItem(JOBS_KEY, JSON.stringify([...jobs, job]));
  try { dispatch(new CustomEvent('hub:presell-deploy-jobs-updated')); } catch { /* Persistência já confirmada; a interface poderá atualizar ao reabrir. */ }
  return job;
}
