import {parseGoogleAdsCampaignName} from '../google-ads/google-ads-campaign-name-parser.mjs?v=6';
import {exploreUrl} from '../curadoria/trends-domain.mjs';

export function campaignProductTrendsUrl(snapshot, source = null) {
  const campaign = snapshot?.googleAdsCampaignAction?.campaignName || snapshot?.name || '';
  const parsed = parseGoogleAdsCampaignName(campaign);
  const candidates = [source?.productName, source?.offerName, parsed.ok ? parsed.product : '', snapshot?.productName];
  const term = candidates.map(value=>String(value||'').trim()).find(value=>value && !/^(?:Sem nome|Oferta (?:Guru\s*Media|ClickBank))$/i.test(value));
  return term ? exploreUrl(term) : null;
}
