export function showCaptureHistoryRecord(record) {
  return Boolean(record?.id && record.completedAtUtc && record.eventType !== 'manual_pause');
}

export function hideRoutineD1Review(record, totals) {
  if (record?.periodType !== 'D-1' || record.executionMode !== 'automatic' || record.executionPass !== 'reconciliation' || record.status !== 'completed') return false;
  return totals?.coverage?.complete === true && Number(record.comparedCampaignDateCount) > 0 && Number(record.captureDatesWithoutBaseline) === 0 && Number(record.diffRowCount) === 0 && Number(record.changedFieldCount) === 0 && Array.isArray(record.changes) && record.changes.length === 0;
}
