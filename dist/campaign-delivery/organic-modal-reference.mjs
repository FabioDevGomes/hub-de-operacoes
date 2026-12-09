/** Identify a modal generation by delivery ID; never infer identity from product name. */
export function findModalReferences(deliveryId, jobs) {
  if (typeof deliveryId !== 'string' || !/^delivery-[A-Za-z0-9-]{1,100}$/.test(deliveryId) || !Array.isArray(jobs)) return {status:'unavailable',references:[]};
  const references=[];
  for(const job of jobs){
    if(job?.campaignDeliveryId!==deliveryId || (job.presellType||'popup')!=='popup' || job.status==='superseded' || typeof job.id!=='string' || !Array.isArray(job.targets))continue;
    for(const target of job.targets){
      const source=typeof target?.sourceDirectory==='string'?target.sourceDirectory.trim():'';
      if(!source || target.status==='superseded' || target.deploymentState==='superseded')continue;
      if(!references.some(x=>x.source.toLowerCase()===source.toLowerCase()))references.push({jobId:job.id,source});
    }
  }
  return {status:references.length?'available':'missing',references};
}
