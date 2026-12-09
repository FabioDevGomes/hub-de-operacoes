import { GOOGLE_ADS_FINAL_URL_HOST_CACHE_TTL_MS } from './google-ads-final-url-host-cache.mjs?v=2';

// O cache contém somente hostnames de anúncios ativos; não representa a URL final completa.
export function historyFinalHostResult(cache, change, now = Date.now()) {
  const customer = String(change?.customerId || '').replace(/\D/g, '');
  const campaign = String(change?.campaignId || '');
  const manager = String(change?.managerCustomerId || '').replace(/\D/g, '');
  if (!/^\d{10}$/.test(customer) || !/^[1-9]\d{0,19}$/.test(campaign)) return {status:'unavailable', hosts:[]};
  const accounts = (Array.isArray(cache?.accounts) ? cache.accounts : []).filter(account => account.customerId === customer && (!manager || account.managerCustomerId === manager));
  if (accounts.length !== 1) return {status:'unavailable', hosts:[]};
  const account = accounts[0], refreshed = Date.parse(account.refreshedAtUtc || ''), age = now - refreshed;
  if (!Number.isFinite(refreshed) || !Number.isFinite(age) || age < 0) return {status:'unavailable', hosts:[]};
  if (age >= GOOGLE_ADS_FINAL_URL_HOST_CACHE_TTL_MS) return {status:'expired', hosts:[]};
  const hosts = [...new Set((account.rows || []).filter(row => row.campaignId === campaign && row.campaignStatus === 'ENABLED' && row.adStatus === 'ENABLED').flatMap(row => row.hostnames || []))];
  return {status:hosts.length ? 'found' : 'not_found', hosts, refreshedAtUtc:account.refreshedAtUtc};
}
