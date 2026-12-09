const PREFIX = 'hub:presell-agent-selection:v1:';
function keyFor(deliveryId) {
  const id = String(deliveryId || '').trim();
  if (!id) throw new Error('Selecione uma entrega para salvar as contas.');
  return PREFIX + encodeURIComponent(id);
}
export function readAgentSelection(deliveryId, storage = localStorage) {
  const raw = storage.getItem(keyFor(deliveryId));
  if (raw == null) return { schemaVersion: 1, managerId: '', byManager: {} };
  let value;
  try { value = JSON.parse(raw); } catch { throw new Error('A seleção salva está inválida e foi preservada.'); }
  if (!value || value.schemaVersion !== 1 || !value.byManager || typeof value.byManager !== 'object' || Array.isArray(value.byManager)) throw new Error('A seleção salva tem formato desconhecido e foi preservada.');
  return value;
}
export function writeAgentSelection(deliveryId, selection, storage = localStorage) {
  const previous = readAgentSelection(deliveryId, storage);
  const managerId = String(selection?.managerId || '');
  if (managerId && !/^\d{10}$/.test(managerId)) throw new Error('MCC inválida.');
  const accounts = Array.isArray(selection?.accounts) ? selection.accounts : [];
  const seen = new Set();
  const normalized = accounts.map(item => {
    const accountId = String(item?.accountId || '');
    if (!/^\d{10}$/.test(accountId) || seen.has(accountId)) throw new Error('Conta inválida ou duplicada.');
    seen.add(accountId);
    return { accountId, selected: item.selected === true, url: String(item.url || '') };
  });
  const byManager = { ...previous.byManager };
  if (managerId) byManager[managerId] = normalized;
  const next = { ...previous, schemaVersion: 1, managerId, byManager };
  if (selection?.sourceDirectory !== undefined) next.sourceDirectory = String(selection.sourceDirectory || '');
  if (selection?.platform !== undefined) next.platform = String(selection.platform || '');
  if (selection?.subdomainPrefix !== undefined) next.subdomainPrefix = String(selection.subdomainPrefix || '');
  storage.setItem(keyFor(deliveryId), JSON.stringify(next));
  return next;
}
