export function canRemoveCurationDelivery(delivery, progress) {
  if (!delivery || delivery.removedAtUtc || !progress?.curadoria || progress.ambiguous || progress.complete) return false;
  const completedAssets = progress.assets && (!progress.assetsBypassed || ['completed','completed_with_warnings'].includes(delivery.assetStudioWork?.status));
  return !(completedAssets || progress.presell || Boolean(progress.batch?.campaigns?.length));
}
