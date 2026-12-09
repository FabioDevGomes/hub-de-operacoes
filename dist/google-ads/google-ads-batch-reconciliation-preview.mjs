import {parseGoogleAdsCampaignName} from './google-ads-campaign-name-parser.mjs';
import {normalizeCampaignSequenceProduct} from './google-ads-campaign-sequence-domain.mjs';
import {planejarHistorico} from './google-ads-batch-history-plan.mjs';
const identity=c=>`${c.managerCustomerId}:${c.customerId}:${c.campaignId}`;
const valid=c=>/^\d{10}$/.test(String(c?.managerCustomerId)) && /^\d{10}$/.test(String(c?.customerId)) && /^[1-9]\d*$/.test(String(c?.campaignId)) && /^[1-9]\d*$/.test(String(c?.adGroupId)) && c?.status==='PAUSED';
function signature(campaign) {const c=parseGoogleAdsCampaignName(campaign?.campaignName);if(!c.ok)return '';return JSON.stringify({date:c.sourceDate,product:normalizeCampaignSequenceProduct(c.product),platform:c.platformCode,model:c.biddingModelCode,mode:c.geoTargetingMode,countries:[...c.countries].sort(),tags:[...c.extraTags].sort(),currency:c.commissionCurrency,commission:Number(c.commissionAmount).toFixed(2)});}
export function prepararPrevia(store,options) {
  const source=store?.batches?.find(b=>b.id===options.sourceId),destination=store?.batches?.find(b=>b.id===options.destinationId);
  if (!source || !destination || source===destination) throw Error('Lotes não encontrados ou iguais.');
  const campaigns=[...(destination.campaigns||[]),...(source.campaigns||[])];
  if (!campaigns.length || campaigns.some(c=>!valid(c))) throw Error('Identidade, grupo ou pausa não comprovados no registro.');
  const sig=signature(campaigns[0]);if(!sig || campaigns.some(c=>signature(c)!==sig)) throw Error('Dados comerciais ou segmentação dos nomes divergem.');
  if(new Set(campaigns.map(identity)).size!==campaigns.length) throw Error('Campanha duplicada.');
  const proposed=planejarHistorico(store,options),archive=proposed.archivedBatches.find(a=>a.sourceId===options.sourceId),output=proposed.batches.find(b=>b.id===options.destinationId);
  return {sourceId:source.id,destinationId:destination.id,campaigns:output.campaigns.map(c=>({customerId:c.customerId,campaignId:c.campaignId,campaignName:c.campaignName,status:c.status})),sourceSnapshot:archive.sourceSnapshot,destinationSnapshot:archive.destinationSnapshot,imageManualVerifications:output.imageManualVerifications};
}
