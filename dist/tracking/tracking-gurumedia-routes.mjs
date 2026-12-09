import { resolveTrackMcc } from '../accounts/accounts-presell-domain.mjs?v=4';
import { isGoogleAdsPurchaseUploadAction } from '../google-ads/google-ads-conversion-actions-domain.mjs?v=1';

export function buildGuruMediaRoutes(tracks, accounts, settings) {
  const candidates = new Map();
  let omitted = 0;
  for (const track of tracks.filter(row => row.platform === 'gurumedia')) {
    const host = typeof track.hostname === 'string' ? track.hostname : '';
    const productKey = typeof track.productKey === 'string' ? track.productKey : '';
    const mcc = resolveTrackMcc(accounts, track);
    const mccId = mcc.managerCustomerId;
    const setting = settings.find(item => item.mccCustomerId === mccId);
    if (!/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(?:\.(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?))*$/.test(host)
        || !/^[a-z0-9](?:[a-z0-9._-]{0,251}[a-z0-9])?$/.test(productKey)
        || mcc.status !== 'identified' || !mccId || !mcc.customerId || mcc.customerIdAmbiguous
        || !setting || !isGoogleAdsPurchaseUploadAction(setting)
        || !new RegExp(`^customers/${mccId}/conversionActions/[1-9][0-9]{0,19}$`).test(setting.resourceName)) {
      omitted++;
      continue;
    }
    const key = `${host}\u0000${productKey}`;
    const matches = candidates.get(key) || [];
    matches.push({ presell_host: host, product_key: productKey, customer_id: mcc.customerId,
      mcc_customer_id: mccId, conversion_action_resource_name: setting.resourceName });
    candidates.set(key, matches);
  }
  const routes = [];
  for (const matches of candidates.values()) {
    if (matches.length === 1) routes.push(matches[0]);
    else omitted += matches.length;
  }
  return { routes, omitted };
}
