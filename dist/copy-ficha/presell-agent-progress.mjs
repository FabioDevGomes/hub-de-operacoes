// Ordenação estável e isolada por entrega; não altera os registros armazenados.
export function orderAgentReviewVersions(records, deliveryId, presellType = null) {
  return records.map((record, index) => ({ record, index, time: Date.parse(record?.createdAtUtc) }))
    .filter(item => item.record?.campaignDeliveryId === deliveryId && (presellType === null || (item.record?.presellType || 'popup') === presellType))
    .sort((a, b) => (Number.isFinite(a.time) ? a.time : 0) - (Number.isFinite(b.time) ? b.time : 0) || a.index - b.index)
    .map(item => item.record);
}
