// Verifica a meta sem alterar o Google Ads e registra evidência nas duas cópias.
// Leituras e gravações são injetadas para permitir testes sem dados reais.
export async function validarMetaPendente({campaign,lock,readLocal,readCentral,inspect,writeLocal,writeCentral,now=()=>new Date().toISOString()}) {
  const key=c=>JSON.stringify([c?.managerCustomerId,c?.customerId,c?.campaignId,c?.campaignName]);
  if (!campaign || campaign.goalVerification?.noStandardGoals !== false || !campaign.campaignId || ![lock,readLocal,readCentral,inspect,writeLocal,writeCentral,now].every(fn=>typeof fn==='function')) throw Error('Campanha ou serviços inválidos.');
  return lock(async()=>{
    const local=await readLocal(),central=await readCentral();
    const find=(data)=>{const items=data?.campaigns?.filter(c=>key(c)===key(campaign));if(items?.length!==1)throw Error('Campanha ausente ou ambígua.');return items[0]};
    const a=find(local),b=find(central);
    if(a.goalVerification?.noStandardGoals!==false || ![true,false].includes(b.goalVerification?.noStandardGoals)) throw Error('A pendência mudou; atualize a tela.');
    const verified=await inspect(campaign);
    if (verified?.campaignId!==String(campaign.campaignId) || verified.goalVerified!==true || !campaign.customConversionGoalName || verified.goalName!==campaign.customConversionGoalName || !verified.conversionActionName || !campaign.conversionActionResourceName || verified.conversionActionResourceName!==campaign.conversionActionResourceName || verified.conversionActionName!==campaign.conversionActionName) throw Error('A meta ainda não foi confirmada.');
    if (verified.positiveGeoTargetType !== 'PRESENCE') throw Error('A segmentação por presença não foi confirmada para esta campanha.');
    const checkedAt=now();if(!Number.isFinite(Date.parse(checkedAt)))throw Error('Data da conferência inválida.');
    if(JSON.stringify(await readLocal())!==JSON.stringify(local) || JSON.stringify(await readCentral())!==JSON.stringify(central))throw Error('As cópias mudaram durante a conferência.');
    const previous=b.goalVerification;
    if(previous.noStandardGoals===true && (previous.goalName!==verified.goalName || previous.actionName!==verified.conversionActionName || !Number.isFinite(Date.parse(previous.checkedAt))))throw Error('Confirmação central divergente.');
    if(previous.noStandardGoals===true && (previous.positiveGeoTargetType || '') !== (verified.positiveGeoTargetType === 'PRESENCE' ? 'PRESENCE' : ''))throw Error('A localização mudou durante a reconciliação; confira novamente.');
    const evidence=previous.noStandardGoals===true ? previous : {...a.goalVerification,checkedAt,goalName:verified.goalName,actionName:verified.conversionActionName,noStandardGoals:true,standardGoalsPending:[],positiveGeoTargetType:verified.positiveGeoTargetType === 'PRESENCE' ? 'PRESENCE' : ''};
    if(previous.noStandardGoals===false) await writeCentral(central,key(campaign),evidence);
    await writeLocal(local,key(campaign),evidence);
    const nextLocal=find(await readLocal()),nextCentral=find(await readCentral());
    if(JSON.stringify(nextLocal.goalVerification)!==JSON.stringify(evidence) || JSON.stringify(nextCentral.goalVerification)!==JSON.stringify(evidence) || (nextLocal.positiveGeoTargetType||'')!==evidence.positiveGeoTargetType || (nextCentral.positiveGeoTargetType||'')!==evidence.positiveGeoTargetType)throw Error('Confirmação não conciliada nas duas cópias.');
    return evidence;
  });
}
