import { parseGoogleAdsCampaignName } from '../google-ads/google-ads-campaign-name-parser.mjs?v=6';
import { normalizeCampaignSequenceProduct } from '../google-ads/google-ads-campaign-sequence-domain.mjs?v=1';

const digits = value => String(value || '').replace(/\D/g, '');
const identity = item => {
  const manager = digits(item?.managerCustomerId), customer = digits(item?.customerId), campaign = String(item?.campaignId || '');
  return /^\d{10}$/.test(manager) && /^\d{10}$/.test(customer) && /^[1-9]\d*$/.test(campaign) ? `${manager}:${customer}:${campaign}` : '';
};

export function campaignBatchNumber(name, action, batches) {
  const original = String(name || ''), parsed = parseGoogleAdsCampaignName(original), key = identity(action);
  if (!parsed.ok || !key || !Array.isArray(batches)) return null;
  const product = normalizeCampaignSequenceProduct(parsed.product);
  const matches = batches.filter(batch => Array.isArray(batch?.campaigns) && batch.campaigns.some(item => identity(item) === key));
  if (matches.length !== 1) return null;
  const related = batches.filter(batch => Array.isArray(batch?.campaigns) && batch.campaigns.some(item => {
    const entry = parseGoogleAdsCampaignName(item?.campaignName);
    return entry.ok && normalizeCampaignSequenceProduct(entry.product) === product;
  }));
  if (related.some(batch => !batch.id || !Number.isFinite(Date.parse(batch.createdAt)) || batch.campaigns.some(item => {
    const entry = parseGoogleAdsCampaignName(item?.campaignName);
    return !entry.ok || normalizeCampaignSequenceProduct(entry.product) !== product;
  }))) return null;
  related.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  if (new Set(related.map(batch => batch.id)).size !== related.length || new Set(related.map(batch => Date.parse(batch.createdAt))).size !== related.length) return null;
  const position = related.indexOf(matches[0]) + 1;
  return position > 0 ? position : null;
}

export function campaignTitleWithBatch(name, action, batches) {
  const original = String(name || ''), position = campaignBatchNumber(original, action, batches);
  if (position == null || position < 2 || position > 9) return original;
  return original.replace(/(\s+)(\d{1,3}B?)(\s+\()/i, `$1L${position} $2$3`);
}
