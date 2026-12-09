// Sum the change in cost only for campaigns with newly observed clicks.
export function historyClickCost(changes) {
  const totals = new Map();
  let missing = 0;
  for (const change of Array.isArray(changes) ? changes : []) {
    const fields = Array.isArray(change?.fields) ? change.fields : [];
    const clicks = fields.find(field => field?.key === 'clicks');
    if (!clicks || typeof clicks.before !== 'number' || typeof clicks.after !== 'number' || clicks.after <= clicks.before) continue;
    const cost = fields.find(field => field?.key === 'costMicros');
    const currency = String(change.currencyCode || '').trim().toUpperCase();
    if (!cost || !Number.isFinite(cost.before) || !Number.isFinite(cost.after) || !/^[A-Z]{3}$/.test(currency)) { missing++; continue; }
    totals.set(currency, (totals.get(currency) || 0) + cost.after - cost.before);
  }
  return { totals: [...totals].map(([currency, micros]) => ({ currency, micros })), missing };
}
