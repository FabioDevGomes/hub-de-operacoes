export function resolveOrganicDelivery(id, deliveries) {
  const key = String(id || '').trim();
  if (!key || !Array.isArray(deliveries)) return null;
  const matches = deliveries.filter(item => item && !item.removedAtUtc && item.id === key);
  return matches.length === 1 && String(matches[0].productName || '').trim() ? matches[0] : null;
}

export function organicEntryAvailable(progress, duplicateDeliveries) {
  return Boolean(progress?.complete && !progress.ambiguous && !progress.expansionBlocked && !duplicateDeliveries);
}

export function inspectRobustBaseReference(id, storage) {
  if (!id) return {state:'unavailable'};
  let raw, previewRaw;
  try { raw=storage.getItem('hub:robust-approved-base:v1:'+encodeURIComponent(id)); previewRaw=storage.getItem('hub:robust-first-fdp:v1:'+encodeURIComponent(id)); } catch { return {state:'unavailable'}; }
  if (raw === null) return {state:'missing'};
  let base, preview;
  try { base=JSON.parse(raw); preview=previewRaw===null?null:JSON.parse(previewRaw); } catch { return {state:'invalid'}; }
  if (!base || base.ready!==true || base.id_entrega!==id || !/^tarefa-[a-f0-9]{32}$/.test(base.id_tarefa || '') || !Number.isInteger(base.tentativa) || base.tentativa<1 || base.tentativa>999 || typeof base.sourceDirectory!=='string' || !base.sourceDirectory.trim() || typeof base.fingerprint!=='string' || !base.fingerprint.trim()) return {state:'invalid'};
  if (!preview || !preview.id || !Number.isInteger(Number(preview.attempt)) || Number(preview.attempt)<1) return {state:'unverified',attempt:base.tentativa};
  if (preview.id!==base.id_tarefa || Number(preview.attempt)!==base.tentativa) return {state:'changed',attempt:base.tentativa};
  return {state:'registered',attempt:base.tentativa};
}

export function inspectPresellType(delivery) {
  if (!delivery || typeof delivery !== 'object') return {state:'unavailable'};
  const value=delivery.presellType;
  if (value===null || value===undefined || value==='') return {state:'legacy'};
  if (value==='popup') return {state:'modal'};
  if (value==='robusta') return {state:'robusta'};
  return {state:'unknown'};
}
