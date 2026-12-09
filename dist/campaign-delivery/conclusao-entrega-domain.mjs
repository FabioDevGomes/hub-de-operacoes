// Só conclui após identificar todas as campanhas previstas, inclusive quando a execução é interrompida.
export function previewCampaignsCovered(data) {
  const entries=data?.preview?.entries, campaigns=data?.createdCampaigns;
  if(!Array.isArray(entries)||!entries.length||!Array.isArray(campaigns))return false;
  const key=item=>[item?.managerCustomerId,item?.customerId,item?.campaignName].map(x=>String(x||'').trim()).join(':');
  const expected=entries.map(key), actual=campaigns.map(key);
  if(expected.some(k=>k.split(':').some(part=>!part))||new Set(expected).size!==expected.length||new Set(actual).size!==actual.length)return false;
  return expected.every(k=>actual.includes(k));
}

// A confirmação só é válida para o conjunto e os recursos conferidos no momento.
export function pendingDeliveryCompletion(progress) {
  if (!progress) return ['Não foi possível conferir a entrega.'];
  const issues=[];
  if(progress.ambiguous)issues.push('Há mais de um lote vinculado à entrega.');
  if(progress.expansionBlocked)issues.push('A ampliação do lote ainda precisa ser concluída.');
  if(progress.previewCampaignsCovered===false)issues.push('Há campanhas da prévia ainda não confirmadas no lote.');
  if(!progress.curadoria)issues.push('Curadoria pendente.');
  if(!progress.presell)issues.push('Pré-sell ou endereços por conta pendentes.');
  if(!progress.campaign)issues.push('Campanhas ou configurações pendentes.');
  const campaigns=progress.batch?.campaigns;
  if(!Array.isArray(campaigns)||!campaigns.length)issues.push('Nenhuma campanha vinculada ao lote.');
  else if(campaigns.some(c=>c.status!=='ENABLED'))issues.push('Há campanhas sem status ativo confirmado no Hub.');
  if(!progress.shared?.images)issues.push('Imagens pendentes de confirmação.');
  if(progress.squareImages !== true)issues.push('Confirmação de imagem quadrada pendente nas contas compatíveis.');
  if(!progress.shared?.sitelinks)issues.push('Sitelinks pendentes de confirmação.');
  if(!progress.shared?.targeting)issues.push('Segmentação pendente de confirmação.');
  if(!progress.shared?.exclusions)issues.push('Exclusões pendentes de confirmação.');
  return issues;
}

export function completionFingerprint(progress) {
  if (pendingDeliveryCompletion(progress).length) return '';
  const campaigns = progress.batch.campaigns.map(c => ({customerId:String(c.customerId||''),campaignId:String(c.campaignId||''),status:c.status, sitelinksResult:c.sitelinksResult||null, audienceTargetingResult:c.audienceTargetingResult||null, audienceExclusionsResult:c.audienceExclusionsResult||null}));
  if (campaigns.some(c=>!/^\d{10}$/.test(c.customerId)||!/^[1-9]\d{0,19}$/.test(c.campaignId))) return '';
  campaigns.sort((a,b)=>(a.customerId+':'+a.campaignId).localeCompare(b.customerId+':'+b.campaignId));
  if(new Set(campaigns.map(c=>c.customerId+':'+c.campaignId)).size!==campaigns.length)return '';
  return JSON.stringify({batchId:progress.batch.id,updatedAt:progress.batch.updatedAt||progress.centralWorkflowUpdatedAt||'',campaigns,shared:progress.shared,uploads:progress.batch.imageAssetUploads||[],sitelinks:progress.batch.sitelinks||[],confirmations:progress.batch.workflowConfirmations||{}});
}

export function applyDeliveryCompletion(progress,snapshot,deliveryId) {
  if (!progress || snapshot?.data?.deliveryCompletionRequired !== true) return progress;
  const workflow=snapshot.data.workflowStatus;
  const squareImages=workflow?.batchId===progress.batch?.id && workflow?.updatedAt===(progress.batch?.updatedAt||progress.centralWorkflowUpdatedAt) && workflow?.squareImages===true;
  progress={...progress,squareImages,previewCampaignsCovered:previewCampaignsCovered(snapshot.data)};
  const fingerprint=completionFingerprint(progress), batchId=progress?.batch?.id;
  const confirmed=Array.isArray(snapshot?.data?.deliveryCompletions) && fingerprint && snapshot.data.deliveryId===deliveryId
    ? snapshot.data.deliveryCompletions.findLast(x=>x?.deliveryId===deliveryId&&x.batchId===batchId&&x.fingerprint===fingerprint&&Number.isFinite(Date.parse(x.recordedAt))) : null;
  return {...progress,deliveryCompletion:confirmed||null,complete:Boolean(confirmed)};
}

export async function recordDeliveryCompletion({request,snapshotId,deliveryId,batchId,fingerprint,now,checkCurrent}) {
  if(!/^[\w-]{1,120}$/.test(snapshotId||'')||!deliveryId||!batchId||!fingerprint||!Number.isFinite(Date.parse(now))||typeof checkCurrent!=='function')throw Error('Dados de conclusão inválidos.');
  const key='hub:campaign-snapshot:v1:'+snapshotId;
  const result=await request('/transaction/read',{operations:[{type:'local_get',input:{key}}]});
  const row=result?.results?.[0];
  if(!Number.isSafeInteger(result?.revision)||result.results?.length!==1||row?.revision!==result.revision||row.state!=='present')throw Error('Cópia central indisponível.');
  const copy=JSON.parse(row.value),data=copy.data;
  if(copy.batchId!==snapshotId||data?.deliveryId!==deliveryId||![data.workflowStatus?.batchId,data.localBatchProvenance?.batchId].includes(batchId))throw Error('O lote central mudou; atualize a entrega.');
  let expected;
  try { expected=JSON.parse(fingerprint); } catch { throw Error('Identificação de conclusão inválida.'); }
  const keyFor=c=>String(c?.customerId||'')+':'+String(c?.campaignId||'')+':'+String(c?.status||'');
  const current=Array.isArray(data.createdCampaigns)?data.createdCampaigns.map(keyFor).sort():[];
  const target=Array.isArray(expected?.campaigns)?expected.campaigns.map(keyFor).sort():[];
  if(data.deliveryCompletionRequired!==true||!previewCampaignsCovered(data)||expected?.batchId!==batchId||!target.length||JSON.stringify(current)!==JSON.stringify(target))throw Error('As campanhas da cópia central mudaram; atualize a entrega.');
  const state=data.workflowStatus;
  const campaignSet=JSON.stringify(expected.campaigns.map(c=>c.customerId+':'+c.campaignId).sort());
  if(!state||state.batchId!==batchId||state.campaignSet!==campaignSet||state.campaignSettings!==true||state.expansionBlocked!==false
    || state.squareImages!==true || !expected.updatedAt || state.updatedAt!==expected.updatedAt
    || ['targeting','exclusions','images','sitelinks'].some(key=>state.shared?.[key]!==true||expected.shared?.[key]!==true)) {
    throw Error('As confirmações centrais mudaram ou não estão completas; atualize a entrega.');
  }
  const history=data.deliveryCompletions??[];
  if(!Array.isArray(history))throw Error('Histórico de conclusão inválido; preservado.');
  if(!checkCurrent(fingerprint,data))throw Error('A entrega mudou ou possui pendências; atualize a entrega.');
  if(history.some(x=>x.deliveryId===deliveryId&&x.batchId===batchId&&x.fingerprint===fingerprint))return {changed:false};
  const entry={deliveryId,batchId,fingerprint,recordedAt:now};
  const next={...copy,savedAt:now,data:{...data,deliveryCompletions:[...history,entry]}};
  const written=await request('/transaction',{expectedRevision:result.revision,operations:[{type:'local_put',input:{key,value:JSON.stringify(next),expectedState:'present',expectedValue:row.value}}]});
  if(!Number.isSafeInteger(written?.revision)||written.results?.length!==1||written.results[0]?.revision!==written.revision)throw Error('Conclusão não foi confirmada na base central.');
  return {changed:true};
}
