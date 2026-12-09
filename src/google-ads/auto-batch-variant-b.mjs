import {loadGoogleAdsCampaignBatches,appendGoogleAdsCampaignToBatch} from './google-ads-campaign-batches-storage.mjs?v=13';
import {verifyGoogleAdsCampaignsForAssociation} from './google-ads-campaign-duplication-service.mjs?v=7';

const key=x=>[x?.managerCustomerId,x?.customerId,x?.campaignId].map(v=>String(v||'')).join(':');
const digits=v=>String(v||'').replace(/\D/g,'');
export function planVariantBAssociations(campaigns,inventory,batches) {
  const linked=new Set(batches.flatMap(b=>(b.campaigns||[]).map(key))),result=[];
  for(const c of campaigns||[]){
    const name=String(c?.nome_mcc||'').trim(),match=name.match(/^(.*\s\d{1,3})B(\s*\([^)]*\).*)$/i);if(!match)continue;
    const action=inventory.get(String(c.id));if(action?.mappingStatus!=='mapped')continue;
    const managerCustomerId=digits(action.managerCustomerId),customerId=digits(action.customerId),campaignId=String(action.campaignId||'');
    if(!/^\d{10}$/.test(managerCustomerId)||!/^\d{10}$/.test(customerId)||!/^[1-9]\d{0,19}$/.test(campaignId)||linked.has(key({managerCustomerId,customerId,campaignId})))continue;
    const originalName=match[1]+match[2],matches=[];
    for(const batch of batches)for(const entry of batch.campaigns||[])if(entry.campaignName===originalName&&digits(entry.managerCustomerId)===managerCustomerId&&digits(entry.customerId)===customerId)matches.push({batch,entry});
    if(matches.length!==1||!matches[0].batch.id)continue;
    const variants=campaigns.filter(item=>{const a=inventory.get(String(item.id));return String(item?.nome_mcc||'').trim()===name&&a?.mappingStatus==='mapped'&&digits(a.managerCustomerId)===managerCustomerId&&digits(a.customerId)===customerId});
    if(variants.length!==1)continue;
    result.push({batchId:matches[0].batch.id,managerCustomerId,customerId,campaignId,campaignName:name,accountName:matches[0].entry.accountName||''});
  }
  return result;
}

export async function associateDetectedVariants({database,inventory,locks=globalThis.navigator?.locks,storage=globalThis.localStorage,verify=verifyGoogleAdsCampaignsForAssociation,load=loadGoogleAdsCampaignBatches,append=appendGoogleAdsCampaignToBatch}={}) {
  if(!locks?.request)throw Error('Controle de concorrência indisponível.');
  return locks.request('hub:auto-batch-variant-b:v1',{ifAvailable:true},async lock=>{
    if(!lock)return {associated:0,skipped:'em andamento'};
    const planned=planVariantBAssociations(database?.campanhas||[],inventory,load({storage}).batches),results=[];
    for(const candidate of planned){
      const attemptKey='hub:auto-batch-variant-b:attempt:'+key(candidate),prior=Number(storage.getItem(attemptKey)||0),now=Date.now();
      if(prior&&now-prior<24*3600000)continue;
      try{storage.setItem(attemptKey,String(now))}catch{results.push({campaignName:candidate.campaignName,status:'sem espaço para controle de consulta'});continue}
      try{
        const verified=await verify({managerCustomerId:candidate.managerCustomerId,customerId:candidate.customerId,campaigns:[{campaignId:candidate.campaignId,campaignName:candidate.campaignName}]});
        if(verified.length!==1||!verified[0].adGroupId)throw Error('Grupo de anúncios não confirmado.');
        await locks.request('hub-google-ads-cpa-expansion:'+candidate.batchId,async()=>{
          const current=planVariantBAssociations(database?.campanhas||[],inventory,load({storage}).batches);
          if(!current.some(item=>item.batchId===candidate.batchId&&key(item)===key(candidate)))throw Error('O lote ou vínculo mudou durante a conferência.');
          append(candidate.batchId,{...candidate,...verified[0],source:'existing'},{storage});
        });
        results.push({campaignName:candidate.campaignName,status:'associada'});
      }catch(error){results.push({campaignName:candidate.campaignName,status:'não associada',reason:String(error?.message||'falha').slice(0,200)})}
    }
    return {associated:results.filter(x=>x.status==='associada').length,results};
  });
}
