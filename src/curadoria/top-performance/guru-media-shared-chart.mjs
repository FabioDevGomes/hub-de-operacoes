export function sharedChartSource(offer, offers, field) {
  if (!offer || !['trendsChartImage', 'trendsChartImage2'].includes(field)) return null;
  if (offer[field] instanceof Blob) return offer;
  const key = String(offer.productKey || '').trim();
  if (!key) return null;
  return (Array.isArray(offers) ? offers : []).filter(item => item && String(item.productKey || '').trim() === key && item[field] instanceof Blob)
    .sort((a, b) => String(b[`${field}CapturedAt`] || '').localeCompare(String(a[`${field}CapturedAt`] || '')) || String(a.offerId).localeCompare(String(b.offerId)))[0] || null;
}
