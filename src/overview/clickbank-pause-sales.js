(function (global) {
  'use strict';
  const digits = value => String(value || '').replace(/\D/g, '');
  const key = (customerId, campaignId) => JSON.stringify([digits(customerId), String(campaignId || '')]);
  function project(snapshot, campaigns, resolve) {
    if (!snapshot || !Array.isArray(snapshot.sales) || typeof resolve !== 'function') return null;
    const sold = new Set();
    let unresolved = false;
    for (const sale of snapshot.sales) {
      if (sale?.attributionStatus !== 'matched') { unresolved = true; continue; }
      const attribution = resolve(sale, campaigns);
      if (attribution?.status !== 'matched' || !/^\d{10}$/.test(digits(attribution.customerId)) || !/^[1-9]\d{0,19}$/.test(String(attribution.campaignId || ''))) { unresolved = true; continue; }
      sold.add(key(attribution.customerId, attribution.campaignId));
    }
    return { sold, unresolved, metadata: snapshot.metadata };
  }
  function status(row, projection, now = Date.now()) {
    const name = String(row?.c?.nome_campanha_exato || row?.googleAdsCampaignAction?.campaignName || row?.identity?.name || '');
    if (!/\(\s*CB(?:[-\s)]|$)/i.test(name)) return 'other';
    const action = row?.googleAdsCampaignAction || {};
    if (action.mappingStatus !== 'mapped' || !/^\d{10}$/.test(digits(action.customerId)) || !/^[1-9]\d{0,19}$/.test(String(action.campaignId || ''))) return 'unknown';
    if (projection?.sold?.has(key(action.customerId, action.campaignId))) return 'sale';
    const meta = projection?.metadata, generated = Date.parse(meta?.generatedAtUtc || '');
    if (!meta || meta.campaignAttributionComplete !== true || projection.unresolved || !Number.isFinite(generated) || !Number.isFinite(now) || now < generated || now - generated > 300000) return 'unknown';
    return 'none';
  }
  global.HubClickBankPauseSales = { project, status };
})(globalThis);
