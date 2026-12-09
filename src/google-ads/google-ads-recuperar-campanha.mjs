import {conferirCampanhaParaRecuperacao} from './conferencia-recuperacao-campanha.mjs?v=5';

const identity=(a,b)=>String(a?.managerCustomerId||'')===String(b?.managerCustomerId||'') && String(a?.customerId||'')===String(b?.customerId||'') && a?.campaignName===b?.campaignName;
const idOk=x=>/^[1-9]\d{0,19}$/.test(String(x||''));

// Os adaptadores de consulta são somente leitura. Não existe chamada de criação.
// As três gravações são aditivas e podem ser retomadas após uma falha parcial.
export async function recuperarCampanhaExistente({payload,previewId,batchId,draftId,payloadFingerprint,accountName='',geoTargetingSnapshot=null,
  lock,readPreview,readBatch,readCentral,recordCentral,appendBatch,saveResolution,inspectGoal,verifyCampaign,permitirMetaPendente=false,now=()=>new Date().toISOString()}) {
  if (!payload || payload.initialStatus!=='ENABLED' || !previewId || !batchId || !draftId || !/^[a-f0-9]{64}$/i.test(payloadFingerprint||'')
      || ![lock,readPreview,readBatch,readCentral,recordCentral,appendBatch,saveResolution,inspectGoal,verifyCampaign,now].every(x=>typeof x==='function')) throw Error('Dados da recuperação incompletos.');
  return lock('hub-google-ads-cpa-expansion:'+batchId,async()=>{
    const preview=await readPreview(previewId), batch=await readBatch(batchId), central=await readCentral(draftId);
    if (!preview || preview.id!==previewId || preview.batchId!==batchId || preview.draftId!==draftId || preview.invalidatedAt || preview.creationAuditVersion!==2 || preview.creationAuditBaseline!==true || preview.creationAuditLegacyHistory===true || !Number.isFinite(Date.parse(preview.creationAuditStartedAtUtc)) || !Array.isArray(preview.entries) || !batch || batch.id!==batchId || batch.previewId!==previewId || batch.draftId!==draftId || !Array.isArray(batch.campaigns)) throw Error('Lote ou trilha original indisponível.');
    const entries=preview.entries.filter(e=>identity(e,payload));if(entries.length!==1 || entries[0].payloadFingerprint!==payloadFingerprint)throw Error('Identidade ou configuração da prévia mudou.');
    const entry=entries[0],attempts=entry.creationAttempts,attempt=attempts?.at(-1);
    if (!Array.isArray(attempts) || !attempt || !['uncertain','in_flight'].includes(attempt.state) || attempts.filter(a=>a.attemptId===attempt.attemptId).length!==1 || Date.parse(attempt.startedAtUtc)<Date.parse(preview.creationAuditStartedAtUtc)) throw Error('Tentativa original não está pendente ou é ambígua.');
    const data=central?.snapshot?.data;
    if (central?.snapshot?.batchId!==draftId || !Array.isArray(data?.preview?.entries) || !Array.isArray(data.createdCampaigns)) throw Error('Cópia central da preparação divergente.');
    const centralEntries=data.preview.entries.filter(e=>identity(e,payload));
    if (centralEntries.length!==1 || centralEntries[0].payloadFingerprint!==payloadFingerprint) throw Error('Cópia central da preparação divergente.');
    if (data.preview.id!==previewId || data.preview.payloadFingerprint!==preview.payloadFingerprint) {
      // Uma prévia posterior pode conter apenas pendentes. Aceite-a apenas quando
      // as campanhas já vinculadas forem exatamente as mesmas nas duas fontes.
      const campaignKey=c=>JSON.stringify([String(c?.managerCustomerId||''),String(c?.customerId||''),String(c?.campaignName||''),String(c?.campaignId||'')]);
      const localKeys=batch.campaigns.map(campaignKey), centralKeys=data.createdCampaigns.map(campaignKey);
      const extras=data.createdCampaigns.filter(c=>!localKeys.includes(campaignKey(c)));
      if (new Set(localKeys).size!==localKeys.length || new Set(centralKeys).size!==centralKeys.length || localKeys.some(key=>!centralKeys.includes(key)) || extras.length>1 || (extras.length===1 && !identity(extras[0],payload))) throw Error('Cópia central da preparação divergente.');
    }
    const verified=await conferirCampanhaParaRecuperacao(payload,{inspectGoal,verifyCampaign,permitirMetaPendente});
    const checkedAt=now();if(!Number.isFinite(Date.parse(checkedAt)))throw Error('Horário inválido.');
    const freshPreview=await readPreview(previewId), freshBatch=await readBatch(batchId), freshCentral=await readCentral(draftId);
    if(JSON.stringify(freshPreview)!==JSON.stringify(preview) || JSON.stringify(freshBatch)!==JSON.stringify(batch) || freshCentral.raw!==central.raw)throw Error('O lote ou a preparação mudou durante a conferência.');
    const campaign={...verified,managerCustomerId:payload.managerCustomerId,customerId:payload.customerId,accountName,finalUrl:payload.finalUrl,initialStatus:'ENABLED',status:'ENABLED',campaignChannelType:'SEARCH',source:'created',verified:true,geoTargetingSnapshot,
      customConversionGoalName:verified.goalName,conversionActionName:verified.conversionActionName,conversionActionResourceName:verified.conversionActionResourceName,
      goalVerification:{checkedAt,goalName:verified.goalName,actionName:verified.conversionActionName,noStandardGoals:verified.goalVerified===true,standardGoalsPending:verified.standardGoalsPending}};
    const compare=c=>identity(c,campaign) && String(c.campaignId)===String(campaign.campaignId) && String(c.adGroupId)===String(campaign.adGroupId) && c.status==='ENABLED' && c.conversionActionName===campaign.conversionActionName && c.conversionActionResourceName===campaign.conversionActionResourceName && c.customConversionGoalName===campaign.customConversionGoalName;
    const centralMatches=data.createdCampaigns.filter(c=>identity(c,campaign)|| (c.customerId===campaign.customerId && String(c.campaignId)===String(campaign.campaignId)));
    if(centralMatches.length>1 || (centralMatches.length===1 && !compare(centralMatches[0])))throw Error('Cópia central contém campanha divergente.');
    const batchMatches=batch.campaigns.filter(c=>identity(c,campaign)|| (c.customerId===campaign.customerId && String(c.campaignId)===String(campaign.campaignId)));
    if(batchMatches.length>1 || (batchMatches.length===1 && !compare(batchMatches[0])))throw Error('Lote contém campanha divergente.');
    // Se uma tentativa anterior só gravou uma cópia, mantenha a evidência já
    // registrada; uma meta corrigida depois será confirmada no fluxo próprio.
    const stored=[...centralMatches,...batchMatches];
    if(stored.some(c=>![true,false].includes(c.goalVerification?.noStandardGoals)) || (stored.length===2 && JSON.stringify(stored[0].goalVerification)!==JSON.stringify(stored[1].goalVerification))) throw Error('As evidências da meta nas cópias estão divergentes.');
    if(stored.length){
      if(stored[0].goalVerification.noStandardGoals===true && !verified.goalVerified)throw Error('A meta mudou desde a confirmação registrada.');
      campaign.goalVerification=stored[0].goalVerification;
      // Não invente uma comprovação de presença a partir de uma cópia antiga.
      if(stored[0].positiveGeoTargetType!=='PRESENCE') campaign.positiveGeoTargetType='';
      else campaign.positiveGeoTargetType=stored[0].positiveGeoTargetType;
    }
    const resolution={attemptId:attempt.attemptId,campaignId:String(campaign.campaignId),campaignStatus:'ENABLED',checkedAtUtc:checkedAt};
    if(entry.creationResolution) {
      if(entry.creationResolution.attemptId!==resolution.attemptId || entry.creationResolution.campaignId!==resolution.campaignId || entry.creationResolution.campaignStatus!=='ENABLED')throw Error('Já existe outra resolução.');
    }
    if(!centralMatches.length) await recordCentral(draftId,campaign,freshCentral);
    if(!batchMatches.length) await appendBatch(batchId,campaign);
    if(!entry.creationResolution) await saveResolution(previewId,{managerCustomerId:payload.managerCustomerId,customerId:payload.customerId,campaignName:payload.campaignName,resolution});
    const saved=await readPreview(previewId),savedBatch=await readBatch(batchId),savedCentral=await readCentral(draftId);
    if(saved?.entries?.filter(e=>identity(e,payload) && e.creationResolution?.campaignId===String(campaign.campaignId)).length!==1 || savedBatch?.campaigns?.filter(compare).length!==1 || savedCentral?.snapshot?.data?.createdCampaigns?.filter(compare).length!==1) throw Error('A leitura posterior não confirmou todos os vínculos.');
    return {campaign,batchId,previewId};
  });
}

