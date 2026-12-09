// A cópia original é imutável; apenas eventos adicionais de imagem são aceitos.
export function conferirMigracao({local,central,copia,deliveryId,batchId,linkedDraftDeliveryId}) {
 if(!local||!central||!copia||!deliveryId||!batchId)return {status:'indisponivel'};
 const l=(local.batches||[]).filter(x=>x.id===batchId),c=(central.batches||[]).filter(x=>x.id===batchId);
 if(l.length!==1||c.length!==1)return {status:'identidade_ambigua'};
 const linkedByBatch=l[0].formSnapshot?.__hub_campaign_delivery_source?.deliveryId===deliveryId
   &&c[0].formSnapshot?.__hub_campaign_delivery_source?.deliveryId===deliveryId;
 const linkedByDraft=linkedDraftDeliveryId===deliveryId&&Boolean(l[0].draftId)&&l[0].draftId===c[0].draftId;
 if((!linkedByBatch&&!linkedByDraft)||copia.data?.deliveryId!==deliveryId)return {status:'entrega_divergente'};
 const original=copia.data?.localBatchProvenance?.capturedBatch;
 if(copia.data?.localBatchProvenance?.batchId!==batchId||!original)return {status:'proveniencia_indisponivel'};
 const sameOrApprovedConfirmations = value => {
   const before=original.imageManualVerifications ?? [], after=value.imageManualVerifications ?? [];
   if(!Array.isArray(before)||!Array.isArray(after)||after.length<before.length || before.some((v,i)=>JSON.stringify(v)!==JSON.stringify(after[i])))return false;
   const extra=after.slice(before.length);
   if(extra.some(e=>!e?.id||e.source!=='google_ads_ui'||e.linked!==true||!Number.isFinite(Date.parse(e.recordedAt)) || !original.campaigns?.some(c=>c.managerCustomerId===e.managerCustomerId&&c.customerId===e.customerId&&c.campaignId===e.campaignId)))return false;
   if(new Set(after.map(e=>e.id)).size!==after.length)return false;
   const campaignsBefore=original.campaigns, campaignsAfter=value.campaigns;
   if(!Array.isArray(campaignsBefore)||!Array.isArray(campaignsAfter)||campaignsBefore.length!==campaignsAfter.length)return false;
   const nextCampaigns=[];
   for(const before of campaignsBefore){
     const matches=campaignsAfter.filter(item=>String(item.managerCustomerId||'')===String(before.managerCustomerId||'')
       &&String(item.customerId||'')===String(before.customerId||'')&&String(item.campaignId||'')===String(before.campaignId||'')
       &&String(item.campaignName||'')===String(before.campaignName||''));
     if(matches.length!==1)return false;
     const current=matches[0], confirmation=current.manualPresenceConfirmation;
     if(JSON.stringify(before)===JSON.stringify(current)){nextCampaigns.push(structuredClone(before));continue;}
     if(before.manualPresenceConfirmation!==undefined||confirmation?.source!=='user_manual'||confirmation?.positiveGeoTargetType!=='PRESENCE'
       ||!Number.isFinite(Date.parse(confirmation?.confirmedAt||'')))return false;
     const {manualPresenceConfirmation,...withoutConfirmation}=current;
     if(JSON.stringify(before)!==JSON.stringify(withoutConfirmation))return false;
     nextCampaigns.push(structuredClone(current));
   }
   const expected=structuredClone(original);
   expected.campaigns=nextCampaigns;
   if(extra.length) expected.imageManualVerifications=structuredClone(after);
   return JSON.stringify(expected)===JSON.stringify(value);
 };
 const localChanged=!sameOrApprovedConfirmations(l[0]),centralChanged=!sameOrApprovedConfirmations(c[0]);
 if(localChanged||centralChanged)return {status:'divergente',localMudou:localChanged,centralMudou:centralChanged};
 if(JSON.stringify(l[0])!==JSON.stringify(c[0]))return {status:'divergente',localMudou:true,centralMudou:true};
 return {status:'convergente'};
}
