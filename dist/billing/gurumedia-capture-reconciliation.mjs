import { guruMediaMccMatchCandidates } from './billing-domain.mjs?v=15';
import { linkGuruMediaSaleToMccToTransaction } from './billing-storage.mjs?v=23';

export async function readAttributionsReadOnly(indexedDBImpl=globalThis.indexedDB) {
  if(!indexedDBImpl?.databases)return null;
  if(!(await indexedDBImpl.databases()).some(x=>x.name==='hub-tracking-gurumedia-sales'))return null;
  const db=await new Promise((resolve,reject)=>{const q=indexedDBImpl.open('hub-tracking-gurumedia-sales');q.onupgradeneeded=()=>{q.transaction.abort();reject(new Error('Cache GuruMedia indisponível sem migração.'))};q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});
  try {if(!db.objectStoreNames.contains('campaign_attributions'))return null;
    const rows=await new Promise((resolve,reject)=>{const tx=db.transaction('campaign_attributions','readonly'),q=tx.objectStore('campaign_attributions').getAll();tx.oncomplete=()=>resolve(q.result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||new Error('Consulta cancelada.'))});
    return new Map(rows.filter(x=>x?.saleKey&&x?.campaignAttribution).map(x=>[String(x.saleKey).toLowerCase(),x.campaignAttribution]));
  } finally {db.close()}
}

export function selectSafeGuruMatches({base,sales,audit,attributions,inventory}) {
  if(!(attributions instanceof Map)||!(inventory instanceof Map))return [];
  const candidates=guruMediaMccMatchCandidates({sales,campaigns:base.campanhas||[],dailyCaptures:base.google_ads_api_daily_captures||[],captureSnapshots:base.google_ads_api_capture_snapshots||[]});
  const byId=new Map(sales.map(s=>[s.sale_id,s]));
  return candidates.filter(c=>{
    const sale=byId.get(c.sale_id),key=String(sale?.source_ref||'').match(/^gurumedia_postback:([0-9a-f-]{36})$/i)?.[1]?.toLowerCase(),attribution=key&&attributions.get(key),mapped=inventory.get(String(c.mcc_campaign_id));
    return attribution?.status==='matched'&&mapped?.mappingStatus==='mapped'&&String(mapped.campaignId)===String(attribution.campaignId)&&c.account_match&&c.time_zone&&c.date_delta_days===0&&c.conversion_count_before===1&&c.amount_comparable&&c.amount_matches&&candidates.filter(x=>x.sale_id===c.sale_id).length===1&&candidates.filter(x=>x.aggregate_sale_id===c.aggregate_sale_id).length===1&&!audit.some(x=>x.entity_id===c.sale_id&&x.action==='gurumedia_sale_unlinked_from_mcc');
  });
}

export function queueGuruReconciliation(tx,{base,attributions,inventory,onError}) {
  if(!(attributions instanceof Map)||!(inventory instanceof Map))return;
  const sales=tx.objectStore('billing_sales').getAll(),audit=tx.objectStore('billing_audit').getAll();
  audit.onsuccess=()=>{try{for(const candidate of selectSafeGuruMatches({base,sales:sales.result||[],audit:audit.result||[],attributions,inventory}))linkGuruMediaSaleToMccToTransaction(tx,candidate.sale_id,candidate.aggregate_sale_id)}catch(error){onError(error);tx.abort()}};
  sales.onerror=()=>{onError(sales.error);tx.abort()};audit.onerror=()=>{onError(audit.error);tx.abort()};
}
