// A historical preview is usable only when every current campaign is an exact
// member and each account/percentage combination and name is unique.
export function findHistoricalPendingPlan(previews, campaigns) {
  if (!Array.isArray(campaigns) || !campaigns.length || !Array.isArray(previews)) return null;
  const key = row => `${row.managerCustomerId}:${row.customerId}:${row.campaignName}`;
  const current = new Set(campaigns.map(key));
  if (current.size !== campaigns.length) return null;
  const candidates = previews.filter(preview => {
    if (!Array.isArray(preview.entries) || preview.entries.length <= current.size) return false;
    const identities = new Set(), combinations = new Set(), names = new Set();
    for (const row of preview.entries) {
      const percent = Number(row.percent);
      const identity = key(row), combination = `${row.managerCustomerId}:${row.customerId}:${percent}`;
      if (!/^\d{10}$/.test(row.managerCustomerId || '') || !/^\d{10}$/.test(row.customerId || '') || !row.campaignName || !Number.isFinite(percent) || percent <= 0 || percent > 100 || identities.has(identity) || combinations.has(combination) || names.has(row.campaignName)) return false;
      identities.add(identity); combinations.add(combination); names.add(row.campaignName);
    }
    return [...current].every(id => identities.has(id));
  });
  if (!candidates.length) return null;
  const signatures = new Set(candidates.map(p => JSON.stringify(p.entries.map(e => [e.managerCustomerId,e.customerId,e.campaignName,String(e.percent)]).sort((a,b) => JSON.stringify(a).localeCompare(JSON.stringify(b))))));
  // Different matching histories cannot be silently chosen as the true plan.
  if (signatures.size !== 1) return { conflict: true, entries: [] };
  const preview = candidates.sort((a,b) => Date.parse(b.validatedAt) - Date.parse(a.validatedAt))[0];
  return { conflict: false, validatedAt: preview.validatedAt, invalidatedAt: preview.invalidatedAt || '', entries: preview.entries.filter(e => !current.has(key(e))) };
}

// Only compare identical MCC, customer and CPA combinations. Missing rows are not a difference.
export function compareHistoricalPlanNames(entries, historicalEntries) {
  const key = e => String(e.managerCustomerId || '') + ':' + String(e.customerId || '') + ':' + Number(e.percent);
  const history = new Map((historicalEntries || []).map(e => [key(e), e]));
  return (entries || []).map(entry => ({entry, original: history.get(key({...entry.payload, percent:entry.percent}))}))
    .filter(row => row.original && row.original.campaignName !== row.entry.payload.campaignName);
}

// Restore only combinations proved by a single historical plan and the associated lot.
export function applyHistoricalPendingNames(entries, pending, associated, parseName) {
  const key = (manager,customer,percent) => [String(manager || ''),String(customer || ''),Number(percent)].join(':');
  const plan=new Map();
  for (const row of pending) {const k=key(row.managerCustomerId,row.customerId,row.percent);if(plan.has(k))throw Error('Combinação histórica duplicada.');plan.set(k,row);}
  const existing=new Set();
  for (const row of associated) {const parsed=parseName(row.campaignName);if(!parsed.ok || !Number.isFinite(Number(parsed.targetCpaPercent)))throw Error('Não foi possível conferir a faixa de uma campanha associada.');const k=key(row.managerCustomerId,row.customerId,parsed.targetCpaPercent);if(existing.has(k))throw Error('Há campanhas associadas duplicadas para a mesma faixa.');existing.add(k);}
  const result=[];
  for (const entry of entries) {const p=entry.payload;const k=key(p.managerCustomerId,p.customerId,entry.percent);if(existing.has(k))continue;const historical=plan.get(k);if(!historical)throw Error('A combinação selecionada não consta na prévia histórica do lote. Confira as contas e faixas.');const parsed=parseName(historical.campaignName);if(!parsed.ok || Number(parsed.targetCpaPercent)!==Number(entry.percent))throw Error('O nome histórico não corresponde à faixa selecionada.');result.push({...entry,iteration:Number(parsed.iteration),payload:{...p,campaignName:historical.campaignName}});}
  return result;
}
