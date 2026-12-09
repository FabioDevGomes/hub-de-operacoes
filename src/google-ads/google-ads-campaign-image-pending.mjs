// Merge selected images with the valid, saved images already shown in the batch preview.
export function imageUploadCandidates(selected, previews) {
  const images = new Map();
  for (const image of [...(previews || []), ...(selected || [])]) {
    const blob = image.file || image.blob;
    const hash = String(image.imageSha256 || '').toLowerCase();
    if (!hash || !(blob instanceof Blob) || !Number.isInteger(image.width) || !Number.isInteger(image.height)) continue;
    if (!image.localSaved && !image.file) continue;
    images.set(hash, {...image, file:blob, size:Number.isInteger(image.size) ? image.size : blob.size});
  }
  return [...images.values()];
}

// Only confirmed associations for the same account, image and campaign suppress an upload.
export function pendingImageUploadTasks(targets, images, uploads) {
  const records = Array.isArray(uploads) ? uploads : [];
  return (Array.isArray(targets) ? targets : []).flatMap(account => {
    const seen = new Set();
    return (Array.isArray(images) ? images : []).flatMap(image => {
      const hash = String(image?.imageSha256 || '').toLowerCase();
      if (!hash || seen.has(hash)) return [];
      seen.add(hash);
      const confirmed = new Set(records
        .filter(record => record.status === 'uploaded' && record.customerId === account.customerId
          && String(record.imageSha256 || '').toLowerCase() === hash)
        .flatMap(record => Array.isArray(record.campaignIds) ? record.campaignIds.map(String) : []));
      const pending = [...new Set(account.campaignIds.map(String))].filter(id => id && !confirmed.has(id));
      return pending.length ? [{account:{...account,campaignIds:pending},image}] : [];
    });
  });
}
