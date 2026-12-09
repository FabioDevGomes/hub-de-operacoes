(function (global) {
  'use strict';
  function status(row, projection, today, now = Date.now()) {
    const name = String(row?.c?.nome_campanha_exato || row?.googleAdsCampaignAction?.campaignName || row?.identity?.name || '');
    if (!/\(\s*GM(?:[-\s)]|$)/i.test(name)) return 'other';
    const id = String(row?.campaignId || '');
    if (projection?.byCampaignId?.get(id)?.sales?.length > 0) return 'sale';
    const start = String(row?.c?.data_inicio_confirmada || row?.identity?.dateSort || '');
    const date = /^\d{4}-\d{2}-\d{2}$/;
    const generated = Date.parse(projection?.generatedAtUtc || '');
    if (!id || row?.googleAdsCampaignAction?.mappingStatus !== 'mapped' || projection?.available !== true || projection.hasSaleDetails !== true || projection.saleDetailsTruncated === true || Number(projection.unresolvedCallbacks || 0) > 0 || Number(projection.unmatchedLocalCampaignCount || 0) > 0 || Number(projection.unattributedSales || 0) > 0 || !Number.isFinite(generated) || !Number.isFinite(now) || now < generated || now - generated > 300000 || !date.test(start) || !date.test(String(projection.startDate || '')) || !date.test(String(projection.endDate || '')) || !date.test(String(today || '')) || projection.startDate > start || projection.endDate < today) return 'unknown';
    return 'none';
  }
  global.HubGuruMediaPauseSales = { status };
})(globalThis);
