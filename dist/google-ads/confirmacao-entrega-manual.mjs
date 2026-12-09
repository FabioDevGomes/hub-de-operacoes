import {campaignSetSignature} from '../campaign-delivery/progress-domain.mjs?v=12';
const PREFIX='hub:campaign-snapshot:v1:';
export function manualDeliveryProgress(progress,snapshot,deliveryId){
 const data=snapshot?.data, batch=progress?.batch, signature=campaignSetSignature(batch?.campaigns);
 if(!progress || progress.ambiguous || progress.expansionBlocked || !signature || !batch?.id || data?.deliveryId!==deliveryId || campaignSetSignature(data.createdCampaigns)!==signature || batch.campaigns.some(c=>c.goalVerification?.noStandardGoals===false) || data.createdCampaigns.some(c=>c.goalVerification?.noStandardGoals===false)) return progress;
 const records=data.manualDeliveryConfirmations;
 if(!Array.isArray(records))return progress;
 const confirmation=records.findLast(x=>x?.source==='user_manual'&&x.deliveryId===deliveryId&&x.batchId===batch.id&&x.campaignSet===signature&&Number.isFinite(Date.parse(x.recordedAt)));
 if(!confirmation)return progress;
 const shared={...progress.shared,targeting:true,exclusions:true,images:true,sitelinks:true};
 return {...progress,manualDeliveryConfirmation:confirmation,campaign:true,campaignSettings:true,shared,complete:Boolean(progress.curadoria&&progress.presell)};
}
export async function confirmManualDelivery({request,snapshotId,deliveryId,batchId,campaignSet,now,checkCurrent}){
 if(!/^[\w-]{1,120}$/.test(snapshotId||'')||!deliveryId||!batchId||!campaignSet||!Number.isFinite(Date.parse(now))||typeof checkCurrent!=='function')throw Error('Dados de confirmação inválidos.');
 const key=PREFIX+snapshotId,r=await request('/transaction/read',{operations:[{type:'local_get',input:{key}}]});
 const row=r?.results?.[0];if(!Number.isSafeInteger(r?.revision)||r.results?.length!==1||row?.revision!==r.revision||row.state!=='present')throw Error('Cópia central indisponível.');
 const copy=JSON.parse(row.value),data=copy.data;
 if(copy.batchId!==snapshotId||data?.deliveryId!==deliveryId||campaignSetSignature(data.createdCampaigns)!==campaignSet||data.createdCampaigns.some(c=>c.goalVerification?.noStandardGoals===false)||![data.workflowStatus?.batchId,data.localBatchProvenance?.batchId].includes(batchId))throw Error('O lote central mudou ou há meta pendente; confira antes de continuar.');
 const history=data.manualDeliveryConfirmations??[];if(!Array.isArray(history))throw Error('Histórico de confirmações inválido; preservado.');
 if(history.some(e=>e.source==='user_manual'&&e.batchId===batchId&&e.campaignSet===campaignSet&&e.deliveryId===deliveryId))return {changed:false};
 if(!checkCurrent())throw Error('A entrega mudou; atualize a tela.');
 const entry={source:'user_manual',deliveryId,batchId,campaignSet,recordedAt:now};
 const next={...copy,savedAt:now,data:{...data,manualDeliveryConfirmations:[...history,entry]}};
 const result=await request('/transaction',{expectedRevision:r.revision,operations:[{type:'local_put',input:{key,value:JSON.stringify(next),expectedState:'present',expectedValue:row.value}}]});
 if(!Number.isSafeInteger(result?.revision)||result.results?.length!==1||result.results[0]?.revision!==result.revision)throw Error('Registro central não confirmado.');
 return {changed:true};
}
