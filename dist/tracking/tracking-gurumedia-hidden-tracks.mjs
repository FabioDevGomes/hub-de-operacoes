import { resolveTrackCampaignStatuses } from '../accounts/accounts-presell-domain.mjs?v=5';

export const HIDDEN_TRACKS_KEY = 'hub:gurumedia:hidden-tracks:v1';
export function trackIdentity(row) {
  const product = String(row?.productKey || '').trim();
  const host = String(row?.presellHost || '').trim().toLowerCase();
  return product && host ? JSON.stringify([product, host]) : '';
}
export function canHideTrack(row, accountRows) {
  const status = resolveTrackCampaignStatuses(accountRows, row);
  return Boolean(trackIdentity(row)) && status.status === 'identified' && status.active === 0 && status.unknown === 0 && status.paused > 0;
}
export function readHiddenTracks(storage) {
  try {
    const raw = storage?.getItem(HIDDEN_TRACKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.every(value => typeof value === 'string') ? [...new Set(parsed)] : null;
  } catch { return null; }
}
export function setTrackHidden(storage, row, hidden) {
  const identity = trackIdentity(row), previous = readHiddenTracks(storage);
  if (!identity || !previous || !storage?.setItem) return false;
  const next = hidden ? [...new Set([...previous, identity])] : previous.filter(value => value !== identity);
  try { storage.setItem(HIDDEN_TRACKS_KEY, JSON.stringify(next)); return true; } catch { return false; }
}
