import { listCampaignDeliveries } from '../campaign-delivery/delivery-store.mjs?v=22';
import { createCentralDeliveryClient } from '../campaign-delivery/central-delivery-client.mjs';

export async function listPresellDeliveries({ central = false, storage, client = createCentralDeliveryClient() } = {}) {
  const rows = central ? (await client.list()).deliveries : listCampaignDeliveries(storage);
  if (!Array.isArray(rows)) throw new Error('Não foi possível carregar as entregas.');
  return rows.filter(row => row && !row.removedAtUtc && typeof row.id === 'string' && row.id.trim());
}
export function presellDeliveryUrl(id, presellType = 'popup') {
  if (!String(id || '').trim()) throw new Error('Selecione uma entrega.');
  return `/?view=copy&campaign_delivery_id=${encodeURIComponent(id)}${presellType === 'robusta' ? '&presell_type=robusta' : ''}`;
}
export function presellDeliveryLabel(delivery) {
  const name = String(delivery.productName || delivery.offerName || 'Oferta sem nome');
  const platform = String(delivery.platformCode || '').toUpperCase();
  const date = new Date(delivery.createdAt);
  const identity = platform === 'GM' && delivery.offerKey ? `oferta #${delivery.offerKey}` : '';
  const geography = delivery.geoTargetingMode === 'WORLD_US' ? 'Mundo + US' : delivery.geoTargetingMode === 'WORLD' ? 'Mundo' : (delivery.countries || []).join(', ');
  return [name, platform, identity, geography, Number.isFinite(date.getTime()) ? date.toLocaleString('pt-BR') : 'data não informada'].filter(Boolean).join(' · ');
}

export function presellCurationUrl(delivery) {
  const id=String(delivery?.id||'').trim(), key=String(delivery?.offerKey||'').trim(), platform=String(delivery?.platformCode||'').trim().toUpperCase();
  if(!id||!key)return '';
  if(platform==='GM')return '/curadoria/top-performance/?offerId='+encodeURIComponent(key)+'&delivery_id='+encodeURIComponent(id);
  if(platform==='CB')return '/curadoria/clickbank-top-offers/?offerKey='+encodeURIComponent(key);
  return '';
}
