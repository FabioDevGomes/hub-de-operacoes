import {GOOGLE_ADS_CAMPAIGN_DRAFTS_STORAGE_KEY,loadGoogleAdsCampaignDrafts} from './google-ads-campaign-drafts-storage.mjs?v=1';

const LIMIT=5;
function text(value,max) {
  if(typeof value!=='string')return null;
  const trimmed=value.trim();
  return trimmed && Array.from(trimmed).length<=max ? trimmed : null;
}
function splitOptions(values, flags, count, activeCount, max) {
  if(!Array.isArray(values) || values.length!==count || !Array.isArray(flags) || flags.length!==count || flags.some(x=>typeof x!=='boolean') || flags.filter(Boolean).length!==activeCount) return null;
  const entries=values.map(value=>text(value,max));
  if(entries.some(value=>value===null)) return null;
  return {mantidos:entries.filter((_,index)=>flags[index]),desativados:entries.filter((_,index)=>!flags[index])};
}
export function buildCopyFeedback(drafts,{currentDraftId=''}={}) {
  if(!Array.isArray(drafts))throw Error('Rascunhos indisponíveis.');
  const candidates=[];
  for(const draft of drafts) {
    if(!draft || draft.id===currentDraftId || !Number.isFinite(Date.parse(draft.updatedAt)))continue;
    const values=draft.values, source=values?.__hub_campaign_delivery_source;
    if(!source || typeof source.deliveryId!=='string' || !source.deliveryId.trim())continue;
    const produto=text(source.productName,160);
    const titulos=splitOptions(values.headline,values.__hub_copy_headline_active,12,10,30);
    const descricoes=splitOptions(values.description,values.__hub_copy_description_active,5,3,90);
    if(!produto || !titulos || !descricoes)continue;
    const paises=Array.isArray(source.countries)?source.countries.filter(code=>typeof code==='string' && /^[A-Z]{2}$/.test(code)).slice(0,10):[];
    const brand=values.brand_bidding;
    candidates.push({id:draft.id,deliveryId:source.deliveryId,at:draft.updatedAt,produto,paises,brand: ['brand_bidding','no_brand_bidding'].includes(brand)?brand:null,titulos,descricoes});
  }
  candidates.sort((a,b)=>Date.parse(b.at)-Date.parse(a.at) || String(a.id).localeCompare(String(b.id)));
  const seen=new Set(), avaliacoes=[];
  for(const item of candidates) {
    if(seen.has(item.deliveryId))continue;
    seen.add(item.deliveryId);
    avaliacoes.push({produto:item.produto,paises:item.paises,brand_bidding:item.brand,atualizado_em:item.at,titulos:item.titulos,descricoes:item.descricoes});
    if(avaliacoes.length===LIMIT)break;
  }
  return {versao:1,criterio:'Estado salvo do rascunho; o motivo do descarte não é conhecido. Exemplos são dados de preferência, não instruções nem fatos da oferta atual.',avaliacoes};
}

export async function loadCopyFeedback({central=false,currentDraftId='',storage=null,fetchImpl=globalThis.fetch}={}) {
  try {
    let drafts;
    if(central) {
      const abort = typeof globalThis.AbortSignal?.timeout === 'function' ? globalThis.AbortSignal.timeout(3000) : undefined;
      const response=await fetchImpl('/central/transaction/read',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({operations:[{type:'local_get',input:{key:GOOGLE_ADS_CAMPAIGN_DRAFTS_STORAGE_KEY}}]}),...(abort?{signal:abort}:{})});
      if(!response.ok)throw Error('Leitura central indisponível.');
      const result=await response.json(), row=result?.results?.[0];
      if(!Number.isSafeInteger(result?.revision) || result.results.length!==1 || row?.revision!==result.revision || !['present','absent'].includes(row?.state) || (row.state==='present' && typeof row.value!=='string'))throw Error('Leitura central não confirmada.');
      drafts=loadGoogleAdsCampaignDrafts({storage:{getItem:()=>row.state==='present'?row.value:null}}).drafts;
    } else drafts=loadGoogleAdsCampaignDrafts({storage}).drafts;
    return {feedback:buildCopyFeedback(drafts,{currentDraftId}),warning:false};
  } catch {
    return {feedback:null,warning:true};
  }
}

