import {pendingImageUploadTasks} from './google-ads-campaign-image-pending.mjs?v=2';

// Espelha o requisito de imagem quadrada usado na ativação do lote.
export function squareImageActivationReady(batch, eligibility) {
  if (!Array.isArray(batch?.campaigns) || !batch.campaigns.length || !eligibility || typeof eligibility !== 'object') return false;
  const uploads = Array.isArray(batch.imageAssetUploads) ? batch.imageAssetUploads : [];
  const accounts = [...new Set(batch.campaigns.map(c => String(c.customerId || '')))];
  if (accounts.some(id => !/^\d{10}$/.test(id))) return false;
  const eligible = accounts.filter(id => eligibility[id] === 'allowed' || uploads.some(u => u.customerId === id && u.status === 'uploaded')).sort();
  if (!eligible.length) return true;
  const confirmed = Array.isArray(batch.imageUploadConfirmedAccountIds) ? [...batch.imageUploadConfirmedAccountIds].sort() : [];
  if (batch.imageUploadConfirmed === true && confirmed.length === eligible.length && confirmed.every((id,i) => id === eligible[i])) return true;
  return eligible.every(id => uploads.some(upload => {
    if (upload.customerId !== id || upload.status !== 'uploaded' || !Number.isInteger(upload.width) || upload.width < 300
        || upload.width !== upload.height || !/^[a-f0-9]{64}$/i.test(String(upload.imageSha256 || ''))) return false;
    const campaignIds = batch.campaigns.filter(c => String(c.customerId) === id).map(c => String(c.campaignId || '')).sort();
    return campaignIds.length > 0 && pendingImageUploadTasks([{customerId:id,campaignIds}], [{imageSha256:upload.imageSha256}], uploads).length === 0;
  }));
}
