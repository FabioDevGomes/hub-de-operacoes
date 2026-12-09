// Registro manual; não consulta nem altera Google Ads.
export function appendImageVerification(batch, event) {
  const history = batch?.imageManualVerifications ?? [];
  if (!Array.isArray(history)) throw Error('Histórico de imagens ilegível; nenhum dado foi alterado.');
  if (!event || !event.id || event.source !== 'google_ads_ui' || event.linked !== true || !Number.isFinite(Date.parse(event.recordedAt))) throw Error('Conferência inválida.');
  if (!batch.campaigns?.some(c => c.managerCustomerId === event.managerCustomerId && c.customerId === event.customerId && c.campaignId === event.campaignId)) throw Error('Campanha não pertence a este lote.');
  const prior = history.find(x => x.id === event.id);
  if (prior) {
    if (JSON.stringify(prior) !== JSON.stringify(event)) throw Error('Identificador de conferência já utilizado.');
    return batch;
  }
  return {...batch, imageManualVerifications:[...history, {...event}]};
}

export function imageVerificationForCampaign(batch, campaign) {
  const history = batch?.imageManualVerifications ?? [];
  if (!Array.isArray(history)) throw Error('Histórico de imagens ilegível.');
  return history.filter(e => e?.source === 'google_ads_ui' && e?.linked === true && e.managerCustomerId === campaign.managerCustomerId && e.customerId === campaign.customerId && e.campaignId === campaign.campaignId).at(-1) || null;
}
