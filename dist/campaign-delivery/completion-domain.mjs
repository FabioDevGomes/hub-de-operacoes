import {campaignSetSignature} from './progress-domain.mjs?v=13';

export function completionPending(progress) {
  if (!progress || progress.ambiguous || progress.expansionBlocked || !campaignSetSignature(progress.batch?.campaigns)) return ['Confira o lote de campanhas.'];
  const pending=[];
  if(!progress.curadoria)pending.push('Curadoria');
  if(!progress.presell)pending.push('Pré-sell');
  if(!progress.campaign)pending.push('Campanhas');
  if(progress.presence===false)pending.push('Presença');
  if(!progress.shared?.images)pending.push('Imagens');
  else if(progress.squareImages!==true)pending.push('Imagem quadrada nas contas compatíveis');
  if(!progress.shared?.sitelinks)pending.push('Sitelinks');
  if(!progress.shared?.targeting)pending.push('Segmentação');
  if(!progress.shared?.exclusions)pending.push('Exclusões');
  return pending;
}

export function completionProgress(progress,snapshot,deliveryId) {
  if(!progress)return progress;
  const signature=campaignSetSignature(progress.batch?.campaigns);
  const found=Array.isArray(snapshot?.data?.deliveryCompletions) && snapshot.data.deliveryId===deliveryId
    ? snapshot.data.deliveryCompletions.findLast(item=>item?.deliveryId===deliveryId&&item.batchId===progress.batch?.id&&item.campaignSet===signature&&Number.isFinite(Date.parse(item.recordedAt))) : null;
  const state=snapshot?.data?.workflowStatus;
  const squareImages=state?.batchId===progress.batch?.id && state.campaignSet===signature && state.squareImages===true && (!progress.batch?.updatedAt || progress.batch.updatedAt===state.updatedAt);
  progress={...progress,squareImages,shared:{...progress.shared,images:progress.shared?.images === true || (squareImages && state?.shared?.images === true)}};
  const centralGoalPending=Array.isArray(snapshot?.data?.createdCampaigns) && snapshot.data.createdCampaigns.some(c=>c.goalVerification?.noStandardGoals===false);
  const localGoalPending=Array.isArray(progress.batch?.campaigns) && progress.batch.campaigns.some(c=>c.goalVerification?.noStandardGoals===false);
  if(centralGoalPending || localGoalPending) progress={...progress,campaign:false,campaignSettings:false};
  return {...progress,deliveryCompletion:found||null,complete:!centralGoalPending && !localGoalPending && completionPending(progress).length===0};
}

export async function completeDelivery({request,snapshotId,deliveryId,batchId,campaignSet,now,checkCurrent}) {
  if(!/^[\w-]{1,120}$/.test(snapshotId||'')||!deliveryId||!batchId||!campaignSet||!Number.isFinite(Date.parse(now))||typeof checkCurrent!=='function')throw Error('Dados da entrega inválidos.');
  const key='hub:campaign-snapshot:v1:'+snapshotId;
  const result=await request('/transaction/read',{operations:[{type:'local_get',input:{key}}]});const row=result?.results?.[0];
  if(!Number.isSafeInteger(result?.revision)||result.results?.length!==1||row?.revision!==result.revision||row.state!=='present')throw Error('Cópia central indisponível.');
  const copy=JSON.parse(row.value), data=copy.data, state=data?.workflowStatus;
  if(copy.batchId!==snapshotId||data?.deliveryId!==deliveryId||campaignSetSignature(data.createdCampaigns)!==campaignSet
    ||state?.batchId!==batchId||state.campaignSet!==campaignSet||state.expansionBlocked!==false
    ||!['images','sitelinks','targeting','exclusions'].every(key=>state.shared?.[key]===true)
    ||data.createdCampaigns.some(c=>c.goalVerification?.noStandardGoals===false)
    ||state.campaignSettings!==true||state.squareImages!==true||!checkCurrent())throw Error('Há pendências ou os dados da entrega mudaram; confira antes de concluir.');
  const history=data.deliveryCompletions??[];if(!Array.isArray(history))throw Error('Histórico de conclusão inválido.');
  if(history.some(item=>item.deliveryId===deliveryId&&item.batchId===batchId&&item.campaignSet===campaignSet))return {changed:false};
  const entry={deliveryId,batchId,campaignSet,recordedAt:now};
  const next={...copy,savedAt:now,data:{...data,deliveryCompletions:[...history,entry]}};
  const written=await request('/transaction',{expectedRevision:result.revision,operations:[{type:'local_put',input:{key,value:JSON.stringify(next),expectedState:'present',expectedValue:row.value}}]});
  if(!Number.isSafeInteger(written?.revision)||written.results?.length!==1||written.results[0]?.revision!==written.revision)throw Error('Conclusão não confirmada.');
  return {changed:true};
}
