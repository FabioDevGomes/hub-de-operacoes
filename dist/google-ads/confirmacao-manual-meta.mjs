// Registra exclusivamente a declaração do usuário; não consulta Google Ads.
export async function confirmarMetaManual({campaign,lock,readLocal,readCentral,writeLocal,writeCentral,now=()=>new Date().toISOString()}) {
  const key=c=>JSON.stringify([c?.managerCustomerId,c?.customerId,c?.campaignId,c?.campaignName]);
  if(!campaign || campaign.goalVerification?.noStandardGoals!==false || ![lock,readLocal,readCentral,writeLocal,writeCentral,now].every(x=>typeof x==='function'))throw Error('Campanha ou serviços inválidos.');
  return lock(async()=>{
    const local=await readLocal(),central=await readCentral();
    const find=data=>{const rows=data?.campaigns?.filter(c=>key(c)===key(campaign));if(rows?.length!==1)throw Error('Campanha ausente ou ambígua.');return rows[0]};
    const a=find(local),b=find(central);
    if(a.goalVerification?.noStandardGoals!==false || ![true,false].includes(b.goalVerification?.noStandardGoals))throw Error('A pendência mudou; atualize a tela.');
    if(a.customConversionGoalName!==b.customConversionGoalName || a.conversionActionName!==b.conversionActionName || a.conversionActionResourceName!==b.conversionActionResourceName)throw Error('As informações da campanha divergem entre as cópias.');
    const time=now();if(!Number.isFinite(Date.parse(time)))throw Error('Data inválida.');
    if(JSON.stringify(await readLocal())!==JSON.stringify(local)||JSON.stringify(await readCentral())!==JSON.stringify(central))throw Error('O lote mudou; atualize a tela.');
    const prior=b.goalVerification;
    if(prior.noStandardGoals===true && (prior.source!=='user_manual'||prior.goalName!==a.goalVerification.goalName||prior.actionName!==a.goalVerification.actionName))throw Error('A confirmação central é diferente; confira antes de continuar.');
    const evidence=prior.noStandardGoals===true?prior:{...a.goalVerification,checkedAt:time,noStandardGoals:true,standardGoalsPending:[],source:'user_manual'};
    if(prior.noStandardGoals===false)await writeCentral(central,key(campaign),evidence);
    await writeLocal(local,key(campaign),evidence);
    if(JSON.stringify(find(await readLocal()).goalVerification)!==JSON.stringify(evidence)||JSON.stringify(find(await readCentral()).goalVerification)!==JSON.stringify(evidence))throw Error('A confirmação não foi conciliada nas duas cópias.');
    return evidence;
  });
}
