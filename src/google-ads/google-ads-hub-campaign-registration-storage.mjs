export async function registerHubCampaignsAtomically(campaigns,{database,openDb,source,now=new Date().toISOString()}={}){
  const db=await openDb();let result,failure;
  try{
    await new Promise((resolve,reject)=>{
      const tx=db.transaction(['bases'],'readwrite'),store=tx.objectStore('bases'),request=store.get('atual');
      request.onsuccess=()=>{try{
        if(!request.result||request.result.schema!==database.SCHEMA)throw new Error('A base operacional local não está disponível para registrar as campanhas.');
        result=database.registerGoogleAdsHubCreatedCampaigns(request.result,campaigns,{source,now});
        if(result.changed)store.put(result.base,'atual');
      }catch(error){failure=error;tx.abort()}};
      tx.oncomplete=resolve;
      tx.onerror=()=>reject(failure||tx.error);
      tx.onabort=()=>reject(failure||tx.error||new Error('O registro de campanhas foi cancelado.'));
    });
    return result;
  }finally{db.close()}
}
