import {normalize} from './top-performance-domain.mjs';
import {globalCandidatesFromImageRecord} from './guru-media-negative-candidates-domain.mjs';
import {getCandidateReason} from './guru-keyword-reasons.mjs';

// Only exact product identities are shared; similar names are not sufficient.
export function productKeywordSuggestions({offer, offers=[], trends=[], images=[], base=null, campaignProductName=()=>''}={}) {
  const productKey=String(offer?.productKey||'').trim();
  if(!productKey)return {positive:[],negative:[]};
  const result={positive:[],negative:[]}, seen={positive:new Set(),negative:new Set()};
  const add=(kind,term,reason,source)=>{term=String(term||'').trim();const key=term.toLocaleLowerCase('pt-BR');if(!term||seen[kind].has(key))return;seen[kind].add(key);result[kind].push({term,reason:reason||'',source})};
  for(const item of offers.filter(x=>String(x.productKey||'').trim()===productKey)){
    const id=String(item.offerId),trend=trends.find(x=>String(x.offerId)===id),image=images.find(x=>String(x.offerId)===id);
    for(const term of trend?.keywordCandidates||[])add('positive',term,getCandidateReason(item,'positive',term),{type:'offer',offerId:id});
    for(const term of globalCandidatesFromImageRecord(image||{}))add('negative',term,getCandidateReason(item,'negative',term),{type:'offer',offerId:id});
  }
  const names=new Set([offer.productName,offer.canonicalProductName].map(normalize).filter(Boolean));
  const ids=new Set((base?.campanhas||[]).filter(c=>names.has(normalize(campaignProductName(c)))).map(c=>String(c.id)));
  for(const observation of base?.observacoes_diario||[])if(ids.has(String(observation.campanha_id)))for(const event of observation.eventos||[]){
    if(event?.tipo!=='google_ads_campaign_keyword_added'||!['search_terms','search_terms_observed'].includes(event.source)||!['positive','negative'].includes(event.kind))continue;
    const term=String(event.term||'').trim();if(!term||!['EXACT','PHRASE','BROAD'].includes(event.match_type))continue;
    const formatted=event.match_type==='EXACT'?`[${term}]`:event.match_type==='PHRASE'?`"${term}"`:term;
    add(event.kind,formatted,'Palavra-chave adicionada durante os testes.',{type:'campaign',campaignId:String(observation.campanha_id)});
  }
  return result;
}
