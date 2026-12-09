// Reconciles an existing, uncertain creation attempt. It never creates a campaign.
export async function recoverActiveCreationAttempt({previewId, draftId, payload, payloadFingerprint, campaignId, accountName='', geoTargetingSnapshot=null,
  withLock, readPreview, readSnapshot, recoverCampaign, recordCampaign, saveAttempt, saveBatch, checkCurrent=()=>true, now=()=>new Date().toISOString()}) {
  if (!previewId || !draftId || payload?.initialStatus !== 'ENABLED' || !/^[a-f\d]{64}$/i.test(payloadFingerprint || '')
      || !/^[1-9]\d{0,19}$/.test(String(campaignId || '')) || ![withLock,readPreview,readSnapshot,recoverCampaign,recordCampaign,saveAttempt,saveBatch,checkCurrent,now].every(fn=>typeof fn==='function')) {
    throw new Error('A tentativa não contém identificação suficiente para recuperação.');
  }
  const sameIdentity = entry => entry?.managerCustomerId===String(payload.managerCustomerId || '')
    && entry?.customerId===String(payload.customerId || '') && entry?.campaignName===String(payload.campaignName || '');
  const validatePreview = preview => {
    if (!preview?.batchId || preview.draftId !== draftId || preview.invalidatedAt || preview.creationAuditVersion !== 2
        || preview.creationAuditBaseline !== true || preview.creationAuditLegacyHistory === true || !Number.isFinite(Date.parse(preview.creationAuditStartedAtUtc))) {
      throw new Error('A trilha original de criação não está disponível.');
    }
    const entries=preview.entries.filter(sameIdentity);
    if(entries.length!==1 || entries[0].payloadFingerprint!==payloadFingerprint)throw new Error('A campanha não corresponde à prévia original.');
    const attempts=entries[0].creationAttempts || [], last=attempts.at(-1);
    if(!last || !['in_flight','uncertain','created'].includes(last.state) || attempts.slice(0,-1).some(a=>a.state!=='failed')
      || attempts.some(a=>Date.parse(a.startedAtUtc)<Date.parse(preview.creationAuditStartedAtUtc))
      || (last.state==='created' && (last.campaignId!==String(campaignId)||last.campaignStatus!=='ENABLED'))) {
      throw new Error('A trilha contém tentativas incompatíveis; confira antes de recuperar.');
    }
    return {entry:entries[0],attempt:last};
  };
  const validateSnapshot = (snapshot,preview) => {
    const data=snapshot?.data;
    if(snapshot?.batchId!==draftId || data?.preview?.id!==previewId || data.preview.payloadFingerprint!==preview.payloadFingerprint
       || !Array.isArray(data.preview.entries) || data.preview.entries.filter(sameIdentity).length!==1
       || (data.createdCampaigns!==undefined && !Array.isArray(data.createdCampaigns)))throw new Error('A cópia central não corresponde à tentativa original.');
    return data;
  };
  const beforeLock=await readPreview(previewId);
  validatePreview(beforeLock);
  return withLock('hub-google-ads-cpa-expansion:' + beforeLock.batchId, async()=>{
    const preview=await readPreview(previewId), {attempt}=validatePreview(preview);
    if(preview.batchId!==beforeLock.batchId)throw new Error('O vínculo da tentativa mudou; reabra o lote.');
    let snapshot=await readSnapshot(draftId), data=validateSnapshot(snapshot,preview);
    if(!checkCurrent())throw new Error('A preparação mudou; reabra o lote.');
    const result=await recoverCampaign({...payload,campaignId:String(campaignId)});
    if(result?.campaignId!==String(campaignId)||result.campaignName!==payload.campaignName||result.status!=='ENABLED'
      || result.initialStatus!=='ENABLED'||result.adGroupStatus!=='ENABLED'||!result.adGroupId)throw new Error('A recuperação não confirmou a campanha original.');
    const fresh=await readPreview(previewId), freshAttempt=validatePreview(fresh).attempt;
    if(fresh.batchId!==preview.batchId || fresh.payloadFingerprint!==preview.payloadFingerprint || JSON.stringify(freshAttempt)!==JSON.stringify(attempt) || !checkCurrent())throw new Error('A tentativa mudou durante a consulta; confira antes de continuar.');
    snapshot=await readSnapshot(draftId);data=validateSnapshot(snapshot,fresh);
    const candidates=(data.createdCampaigns||[]).filter(sameIdentity);
    if(candidates.length>1)throw new Error('Há mais de uma campanha com essa identificação na cópia central.');
    let campaign=candidates[0];
    if(campaign) {
      if(String(campaign.campaignId)!==String(campaignId)||campaign.source!=='created'||campaign.verified!==true
        ||campaign.status!=='ENABLED'||campaign.initialStatus!=='ENABLED'||String(campaign.adGroupId)!==String(result.adGroupId)
        ||campaign.conversionActionName!==result.conversionActionName||campaign.customConversionGoalName!==result.customConversionGoalName
        ||(payload.conversionActionResourceName && String(campaign.conversionActionResourceName||'')!==String(result.conversionActionResourceName||''))) {
        throw new Error('O resultado salvo diverge da campanha conferida.');
      }
    } else {
      campaign={...result,managerCustomerId:payload.managerCustomerId,customerId:payload.customerId,accountName,
        finalUrl:payload.finalUrl,geoTargetingSnapshot,verified:true,source:'created',campaignChannelType:'SEARCH',audienceGrouped:false};
      await recordCampaign(draftId,campaign);
    }
    const finished=now();
    if(!Number.isFinite(Date.parse(finished)))throw new Error('Horário de recuperação inválido.');
    if(attempt.state!=='created')await saveAttempt(previewId,{managerCustomerId:payload.managerCustomerId,customerId:payload.customerId,campaignName:payload.campaignName,
      attempt:{...attempt,state:'created',completedAtUtc:finished,campaignId:String(campaignId),campaignStatus:'ENABLED',errorMessage:'',diagnostic:null}});
    await saveBatch({batchId:preview.batchId,draftId,previewId,campaign});
    return {batchId:preview.batchId,campaign};
  });
}
