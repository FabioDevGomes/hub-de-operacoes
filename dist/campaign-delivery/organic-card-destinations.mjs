// Resolve only destinations backed by the delivery and its saved organic address.
export function resolveCardDestination(delivery, address, domain) {
  if (!['robusta','popup'].includes(delivery?.presellType) || address?.status !== 'present' || domain?.status !== 'present') return {kind:'pending'};
  const a=address.address, d=domain.config;
  if (a?.deliveryId !== delivery.id || a.type !== delivery.presellType || a.domain !== d?.domain || a.account !== d?.account || typeof a.slug !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(a.slug) || a.slug.length > 80 || ['admin','api','assets','index','produtos','robots','sitemap'].includes(a.slug) || typeof d.domain !== 'string' || d.domain.length>253 || !/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])$/.test(d.domain) || d.domain.includes('..')) return {kind:'pending'};
  return {kind:'organic',url:`https://${d.domain}/produtos/${a.slug}/`};
}
