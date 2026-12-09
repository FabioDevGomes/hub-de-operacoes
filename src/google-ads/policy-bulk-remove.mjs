export function policyAdIdentity(row) {
  const item=row?.item||{},ad=row?.ad||{},identity={managerCustomerId:String(item.managerCustomerId||''),customerId:String(item.customerId||''),campaignId:String(item.campaignId||''),adGroupId:String(ad.adGroupId||''),adId:String(ad.adId||'')};
  if(!/^\d{10}$/.test(identity.managerCustomerId)||!/^\d{10}$/.test(identity.customerId)||![identity.campaignId,identity.adGroupId,identity.adId].every(id=>/^[1-9]\d{0,19}$/.test(id)))return null;
  return identity;
}
export function policyAdKey(row) { const id=policyAdIdentity(row);return id?JSON.stringify(Object.values(id)):''; }
export function selectedPolicyAds(rows,selected) {
  const unique=new Map();for(const row of rows){const key=policyAdKey(row);if(key&&selected.has(key)&&!unique.has(key))unique.set(key,{key,identity:policyAdIdentity(row),campaignName:String(row.item.campaignName||row.item.campaignId)});}
  return [...unique.values()];
}
export async function removePolicyAdsSequentially({items,remove,markReviewed,onProgress=()=>{}}) {
  const results=[];
  for(const item of items){
    onProgress({item,status:'removendo',results:[...results]});
    try { await remove(item.identity); } catch(error) { results.push({item,status:'incerto',message:String(error?.message||'Remoção não confirmada.')});break; }
    try { await markReviewed(item.identity);results.push({item,status:'removido'}); }
    catch(error){results.push({item,status:'registro_pendente',message:String(error?.message||'Registro da análise não confirmado.')});break;}
    onProgress({item,status:'removido',results:[...results]});
  }
  return {results,notRun:items.slice(results.length)};
}
