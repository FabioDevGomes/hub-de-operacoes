// Verificação somente leitura, com serviços injetáveis para testes isolados.
export async function conferirCampanhaParaRecuperacao(payload, {inspectGoal, verifyCampaign, permitirMetaPendente = false}) {
  if (!payload || !/^[0-9]{10}$/.test(String(payload.managerCustomerId || '')) || !/^[0-9]{10}$/.test(String(payload.customerId || '')) || !payload.campaignName || typeof inspectGoal !== 'function' || typeof verifyCampaign !== 'function') throw Error('Identificação ou serviços insuficientes.');
  const expectedName = String(payload.conversionActionName || '').trim();
  const expectedResource = String(payload.conversionActionResourceName || '').trim();
  if (!expectedName || !expectedResource) throw Error('A ação de conversão original não está identificada.');
  const inspection = await inspectGoal(payload);
  const campaign = inspection?.result?.campaign, goal = inspection?.result?.customConversionGoal, config = inspection?.result?.conversionGoalCampaignConfig;
  const actions = inspection?.actions;
  if (!inspection?.found) throw Error('O Google Ads não localizou a campanha pelo nome exato.');
  if (typeof inspection.campaign_positive_geo_target_type !== 'string' || !inspection.campaign_positive_geo_target_type) throw Error('O serviço não confirmou a localização da campanha. Atualize o serviço privado antes de continuar.');
  if (campaign?.name !== payload.campaignName || !/^[1-9]\d{0,19}$/.test(String(campaign.id || ''))) throw Error('A identidade da campanha não foi confirmada.');
  if (campaign.status !== 'ENABLED') throw Error('A campanha não foi confirmada como ativa; status informado: ' + String(campaign.status || 'não informado') + '.');
  if (config?.goalConfigLevel !== 'CAMPAIGN') throw Error('A API ainda não confirmou a meta específica da campanha; origem informada: ' + String(config?.goalConfigLevel || 'não informada') + '.');
  if (!goal?.name || goal.status !== 'ENABLED') throw Error('A meta personalizada não foi confirmada como ativa.');
  if (!Array.isArray(actions) || actions.length !== 1) throw Error('A API não confirmou uma única ação na meta personalizada.');
  const expectedParts = /^customers\/(\d{10})\/conversionActions\/([1-9]\d*)$/.exec(expectedResource);
  const actualParts = /^customers\/(\d{10})\/conversionActions\/([1-9]\d*)$/.exec(String(actions[0]?.resourceName || ''));
  // A ação compartilhada pela MCC pode ser referenciada em relação à conta cliente.
  const sameAction = expectedParts && actualParts && expectedParts[2] === actualParts[2] && expectedParts[1] === payload.managerCustomerId && [payload.managerCustomerId, payload.customerId].includes(actualParts[1]);
  if (actions[0]?.name !== expectedName || !sameAction || actions[0]?.status !== 'ENABLED') throw Error('Ação esperada: ' + expectedName + ' (' + expectedResource + ', ENABLED). Ação consultada: ' + String(actions[0]?.name || 'não informada') + ' (' + String(actions[0]?.resourceName || 'ID não informado') + ', ' + String(actions[0]?.status || 'status não informado') + ').');
  if (inspection.standard_goals_checked !== true || !Array.isArray(inspection.standard_goals)) throw Error('A API não confirmou a situação das metas padrão.');
  const activeStandard=inspection.standard_goals.filter(item=>item?.biddable !== false);
  if (activeStandard.length && !permitirMetaPendente) throw Error('A API informou metas padrão ainda habilitadas para lances: ' + activeStandard.map(item=>String(item?.category||'?')+'/'+String(item?.origin||'?')).join(', ') + '.');
  if (permitirMetaPendente && activeStandard.length>1) throw Error('Há mais de uma meta padrão pendente; confira a configuração antes de recuperar.');
  if (activeStandard.some(item=>typeof item?.biddable !== 'boolean' || typeof item?.category !== 'string' || typeof item?.origin !== 'string')) throw Error('A API não confirmou a situação das metas padrão.');
  const rows = await verifyCampaign({managerCustomerId:payload.managerCustomerId,customerId:payload.customerId,campaigns:[{campaignId:String(campaign.id),campaignName:payload.campaignName}]});
  const row = rows?.[0];
  if (!Array.isArray(rows) || rows.length !== 1 || row.campaignId !== String(campaign.id) || row.campaignName !== payload.campaignName || row.status !== 'ENABLED' || row.channelType !== 'SEARCH' || row.adGroupCount !== 1 || !/^[1-9]\d{0,19}$/.test(String(row.adGroupId || '')) || row.adGroupStatus !== 'ENABLED') throw Error('Campanha ou grupo não confirmado; recuperação bloqueada.');
  return {...row,managerCustomerId:payload.managerCustomerId,customerId:payload.customerId,goalName:goal.name,conversionActionName:expectedName,conversionActionResourceName:expectedResource,positiveGeoTargetType:inspection.campaign_positive_geo_target_type === 'PRESENCE' ? 'PRESENCE' : '',goalVerified:activeStandard.length===0,standardGoalsPending:activeStandard.map(item=>({category:item.category,origin:item.origin}))};
}

