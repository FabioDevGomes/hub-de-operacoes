export async function reactivateCampaignAfterPause({ info, internalCampaignId, checkCapabilities, readConfiguration, changeStatus, recordStatus }) {
  const managerCustomerId=String(info?.managerCustomerId||''),customerId=String(info?.customerId||''),campaignId=String(info?.campaignId||'');
  if(info?.mappingStatus!=='mapped'||!/^\d{10}$/.test(managerCustomerId)||!/^\d{10}$/.test(customerId)||!/^[1-9]\d{0,19}$/.test(campaignId)||!internalCampaignId)throw Error('Campanha sem vínculo confirmado com o Google Ads.');
  const scope={managerCustomerId,customerId},[capability,configuration]=await Promise.all([checkCapabilities(scope),readConfiguration(scope)]);
  if(configuration.customerId!==customerId||configuration.managerCustomerId!==managerCustomerId)throw Error('A leitura pertence a outra conta ou MCC.');
  const campaign=configuration.campaigns.find(item=>item.campaignId===campaignId);
  if(!campaign||campaign.campaignStatus!=='PAUSED')throw Error('A campanha não está confirmada como pausada na leitura atual.');
  if(!capability.enabled||!capability.allowedOperations.includes('enable_campaign'))throw Error('O servidor não liberou a ativação desta campanha.');
  const result=await changeStatus({...scope,campaignId,operation:'enable_campaign'});
  if(result.status!=='ENABLED')throw Error('O Google Ads não confirmou a ativação. Confira o status antes de tentar novamente.');
  const verifiedAtUtc=Number.isFinite(Date.parse(result.verifiedAtUtc||''))?result.verifiedAtUtc:new Date().toISOString();
  let recorded=false;try{recorded=(await recordStatus({campaignId:internalCampaignId,googleCampaignId:campaignId,...scope,managerName:info.managerName||'',accountName:info.accountName||'',campaignName:campaign.campaignName||info.campaignName||'',status:'ENABLED',verifiedAtUtc}))?.recorded===true}catch{}
  return {cancelled:false,recorded,changed:result.changed,verifiedAtUtc};
}
