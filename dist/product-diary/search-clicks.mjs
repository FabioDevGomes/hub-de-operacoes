export function searchCostPerConversion(costMicros, conversions, conversionsComplete) {
  return conversionsComplete === true && Number.isFinite(costMicros) && costMicros >= 0 && Number.isFinite(conversions) && conversions > 0 ? costMicros / 1e6 / conversions : null;
}

export function groupSearchClicks(rows, campaignId) {
  const grouped = new Map();
  for (const row of rows || []) {
    if (String(row.campaignId) !== String(campaignId) || !Number.isSafeInteger(row.clicks) || row.clicks <= 0 || !Number.isFinite(row.costMicros) || row.costMicros < 0) continue;
    const key = JSON.stringify([row.searchTerm, row.keywordText]);
    const entry = grouped.get(key) || { term: String(row.searchTerm || ''), keyword: String(row.keywordText || ''), clicks: 0, cost: 0, conversions: 0, conversionsComplete: true };
    entry.clicks += row.clicks;
    entry.cost += row.costMicros;
    if (typeof row.conversions === 'number' && Number.isFinite(row.conversions) && row.conversions >= 0) entry.conversions += row.conversions;
    else entry.conversionsComplete = false;
    grouped.set(key, entry);
  }
  const items = [...grouped.values()].sort((a, b) => b.clicks - a.clicks || b.cost - a.cost);
  return { items, showConversions: items.some(item => item.conversions > 0), conversionsComplete: items.every(item => item.conversionsComplete), conversions: items.reduce((sum, item) => sum + item.conversions, 0) };
}
