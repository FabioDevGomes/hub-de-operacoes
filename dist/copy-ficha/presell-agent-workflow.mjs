// Orquestração desacoplada da interface e do armazenamento do Hub.
// Os adaptadores devem aplicar as proteções de caminhos e exclusividade de arquivos.
export async function prepareAgentWorkflow({ product, deliveryId, sourceDirectory, affiliateUrl, targets, framing, presellType }, adapters) {
  const name = String(product || '').trim();
  const source = String(sourceDirectory || '').trim();
  if (!name || !source || !String(deliveryId || '').trim()) throw new Error('Selecione uma entrega e informe produto e pasta da página-base.');
  if (!String(affiliateUrl || '').trim()) throw new Error('Confirme o link de afiliado na entrega antes de preparar.');
  if (!Array.isArray(targets) || !targets.length || targets.length > 50) throw new Error('Selecione entre uma e 50 contas.');
  const accountIds = new Set();
  for (const target of targets) {
    const id = String(target.accountId || '').replace(/\D/g, '');
    if (!/^\d{10}$/.test(id) || accountIds.has(id)) throw new Error('Cada destino precisa ter uma conta válida e única.');
    accountIds.add(id);
  }
  const plan = await adapters.preflight({ product: name, deliveryId, sourceDirectory: source, affiliateUrl, targets, framing, ...(presellType ? {presellType} : {}) });
  if (plan?.ready !== true) throw new Error(plan?.error || 'A página-base ou os destinos não passaram pela análise.');
  const tracking = await adapters.prepareTracking(targets.map(target => ({
    enabled: true, accountId: target.accountId, hostname: target.hostname,
    productName: name, platform: target.platform,
  })));
  if (!Array.isArray(tracking?.targets) || tracking.targets.length !== targets.length) throw new Error('O planejamento de tracking está incompleto.');
  const confirmed = await adapters.confirm({ product: name, sourceDirectory: source, targets, plan, tracking: tracking.targets });
  if (!confirmed) return { cancelled: true };
  let registrations = [];
  try { registrations = await tracking.commit(); }
  catch (error) { error.completedTracks = error.committedRegistrations || []; throw error; }
  if (!Array.isArray(registrations) || registrations.length !== targets.length) {
    const error = new Error('O servidor não confirmou todas as Tracks; nenhuma página foi preparada.');
    error.completedTracks = registrations; throw error;
  }
  let pages;
  try { pages = await adapters.materialize({ plan, registrations }); }
  catch (error) { error.completedTracks = registrations; throw error; }
  if (!Array.isArray(pages) || pages.length !== targets.length || pages.some(page => page?.ready !== true)) {
    const error = new Error('A preparação das páginas ficou incompleta; confira as Tracks e pastas antes de repetir.');
    error.completedTracks = registrations; error.pages = pages; throw error;
  }
  try {
    const job = await adapters.queue({ product: name, campaignDeliveryId: deliveryId, targets: pages, ...(presellType ? {presellType} : {}) });
    if (!job) throw new Error('Não foi possível registrar a tarefa de hospedagem.');
    return { cancelled: false, registrations, pages, job };
  } catch (error) { error.completedTracks = registrations; error.pages = pages; throw error; }
}
