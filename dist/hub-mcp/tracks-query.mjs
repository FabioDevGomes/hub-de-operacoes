const normalize = value => String(value || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

function identity(track) {
  const label = String(track.productLabel || track.productKey || '').replace(/-conta-/i, ' conta ');
  const match = /^(.+?)[\s–—-]+conta[\s-]+(\d{3}-\d{3}-\d{4}|\d{10}|\d{4})(?:[\s-]+(?:gm|gurumedia|cb|clickbank))?$/i.exec(label);
  return match ? { product: normalize(match[1]), account: match[2].replace(/\D/g, '') } : null;
}

function campaignProduct(name) {
  const match = /^\s*\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\s*-\s*(.+?)\s+\d+[a-z]?\s*\(/i.exec(String(name || ''));
  return match ? normalize(match[1]) : '';
}

export function queryTracks(cache, base, args = {}) {
  if (Object.keys(args).some(key => !['query', 'offset', 'limit'].includes(key))) throw new Error('Parâmetros de Tracks inválidos.');
  const offset = args.offset ?? 0, limit = args.limit ?? 50;
  if (!Number.isInteger(offset) || offset < 0 || !Number.isInteger(limit) || limit < 1 || limit > 100 || (args.query != null && (typeof args.query !== 'string' || args.query.length > 253))) throw new Error('Filtros de Tracks inválidos.');
  if (!cache?.loaded) return { source: 'cache_local_tracks', updated_at_utc: null, available: false, invalid: !!cache?.invalid, tracks: [], total: null, next_offset: null };
  const tracks = cache.rows.filter(row => row.platform === 'gurumedia');
  const campaigns = (base?.campanhas || []).map(c => ({ name: String(c.nome_mcc || ''), product: campaignProduct(c.nome_mcc), account: String(c.conta_id || c.conta_sufixo || '').replace(/\D/g, ''), status: c.status || null, mcc: (base.mccs || []).find(m => String(m.id) === String(c.mcc_id))?.nome || c.mcc_nome || null }));
  const results = tracks.map(track => {
    const id = identity(track);
    const accounts = id ? [...new Set(campaigns.map(c => c.account).filter(a => a && (id.account.length === 10 ? a === id.account : a.endsWith(id.account))))] : [];
    const candidates = id && accounts.length === 1 ? campaigns.filter(c => c.account === accounts[0] && c.product === id.product) : [];
    const sameIdentity = id ? tracks.filter(other => { const otherId = identity(other); return otherId && otherId.product === id.product && otherId.account === id.account; }) : [];
    const status = !id ? 'identidade_ausente' : accounts.length > 1 ? 'conta_ambigua' : !accounts.length ? 'conta_nao_encontrada' : !candidates.length ? 'campanhas_nao_encontradas' : sameIdentity.length > 1 ? 'tracks_ambiguas' : 'candidatos_por_nome_e_conta';
    return { domain: track.hostname, track: track.productLabel, product_key: track.productKey, offer_id: track.offerId ?? null, account_suffix: id?.account.slice(-4) || null, status, competing_domains: sameIdentity.length > 1 ? sameIdentity.map(x => x.hostname) : [], campaigns: candidates.map(c => ({ name: c.name, account_suffix: c.account.slice(-4), mcc: c.mcc, status: c.status })) };
  }).filter(row => !args.query || normalize(`${row.track} ${row.product_key} ${row.domain}`).includes(normalize(args.query)));
  return { source: 'cache_local_tracks', updated_at_utc: cache.updatedAtUtc, available: true, total: results.length, offset, next_offset: offset + limit < results.length ? offset + limit : null, tracks: results.slice(offset, offset + limit), limitations: ['Campanhas são candidatas por nome e conta, não vínculos confirmados.', 'A lista depende do cache local e pode estar desatualizada; não consulta Google Ads ou atualiza dados.', 'O resultado não comprova cobertura completa do produto em todas as contas.'] };
}
