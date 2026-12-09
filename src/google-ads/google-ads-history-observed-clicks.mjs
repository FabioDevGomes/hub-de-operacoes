export function observedClicksWithoutBaseline(record, snapshot) {
  if (!Array.isArray(record?.comparisonBaselines) || !Array.isArray(snapshot?.accounts)) return [];
  const digits = value => String(value || '').replace(/\D/g, '');
  return snapshot.accounts.flatMap(account => {
    const manager = digits(account.managerCustomerId), customer = digits(account.customerId);
    if (record.comparisonBaselines.some(item => digits(item.managerCustomerId) === manager && digits(item.customerId) === customer)) return [];
    return (Array.isArray(account.campaigns) ? account.campaigns : []).filter(campaign => campaign.metricsAvailable === true && campaign.clicks != null && Number.isFinite(Number(campaign.clicks)) && Number(campaign.clicks) > 0)
      .map(campaign => ({ ...campaign, customerId: account.customerId, managerCustomerId: account.managerCustomerId, managerName: account.managerName, accountName: account.accountName, date: account.date, currencyCode: account.currencyCode }));
  });
}

export function observedClickIndicator(rows) {
  const total = (Array.isArray(rows) ? rows : []).reduce((sum, row) => {
    const clicks = Number(row?.clicks);
    return sum + (Number.isSafeInteger(clicks) && clicks > 0 ? clicks : 0);
  }, 0);
  return { total, dots: Math.min(total, 5), overflow: total > 5 };
}

export function isConfirmedFirstCampaignClick(campaign, comparison) {
  if (Number(campaign?.clicks) !== 1 || !campaign?.campaignInternalId || !/^\d{4}-\d{2}-\d{2}$/.test(String(campaign?.date || ''))) return false;
  const candidates = (Array.isArray(comparison?.campaigns) ? comparison.campaigns : []).filter(item => String(item?.id || '') === String(campaign.campaignInternalId));
  if (candidates.length !== 1) return false;
  const match = candidates[0], start = String(match.data_inicio_confirmada || ''), end = String(campaign.date);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || start > end || !Number.isFinite(Date.parse(start + 'T00:00:00Z'))) return false;
  if (String(match.nome_mcc || '').trim() !== String(campaign.campaignName || '').trim()) return false;
  const digits = value => String(value || '').replace(/\D/g, '');
  if (!digits(match.conta_id) || digits(match.conta_id) !== digits(campaign.customerId)) return false;
  if (digits(match.mcc_id) && digits(match.mcc_id) !== digits(campaign.managerCustomerId)) return false;
  const rows = (Array.isArray(comparison?.dailyRows) ? comparison.dailyRows : []).filter(row => String(row?.campanha_id || '') === String(match.id));
  for (let day = start; day < end;) {
    const matching = rows.filter(row => row.data === day);
    if (matching.length !== 1 || !Array.isArray(matching[0].periodos) || !matching[0].periodos.includes('d1')) return false;
    const value = matching[0]?.celulas?.C?.value;
    if (value === null || value === undefined || value === '' || !Number.isFinite(Number(value)) || Number(value) !== 0) return false;
    const next = new Date(day + 'T00:00:00Z'); next.setUTCDate(next.getUTCDate() + 1); day = next.toISOString().slice(0, 10);
  }
  return true;
}
