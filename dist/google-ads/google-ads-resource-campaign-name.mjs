import { parseGoogleAdsCampaignName } from './google-ads-campaign-name-parser.mjs?v=6';

export function firstResourceCampaignName(campaigns, accountId) {
  const account = String(accountId || '').replace(/\D/g, '');
  if (!account) return '';
  const choices = (Array.isArray(campaigns) ? campaigns : []).filter(c => String(c?.customerId || '').replace(/\D/g, '') === account).map(c => {
    const name = String(c.campaignName || '').trim(), parsed = parseGoogleAdsCampaignName(name);
    return parsed.ok && Number.isInteger(Number(parsed.iteration)) && Number(parsed.iteration) > 0 ? { name, number: Number(parsed.iteration), variant: parsed.iterationVariant || '' } : null;
  }).filter(Boolean).sort((a,b) => a.number - b.number || a.variant.localeCompare(b.variant) || a.name.localeCompare(b.name));
  return choices[0]?.name || '';
}
