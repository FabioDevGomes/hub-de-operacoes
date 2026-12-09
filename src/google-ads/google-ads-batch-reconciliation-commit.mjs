import {planejarHistorico} from './google-ads-batch-history-plan.mjs';
import {prepararPrevia} from './google-ads-batch-reconciliation-preview.mjs';
import {loadGoogleAdsCampaignBatches,GOOGLE_ADS_CAMPAIGN_BATCHES_STORAGE_KEY as KEY} from './google-ads-campaign-batches-storage.mjs';
export function capturarReconciliacao({storage,options}) {
 if(!storage || typeof storage.getItem!=='function' || typeof storage.setItem!=='function')throw Error('Armazenamento indisponível.');
 const raw=storage.getItem(KEY);if(typeof raw!=='string')throw Error('Lotes não encontrados.');
 loadGoogleAdsCampaignBatches({storage});const data=JSON.parse(raw);const result=prepararPrevia(data,options);
 return {raw,options:structuredClone(options),result};
}
export async function aplicarReconciliacao({storage,preview,lock,confirmWindow}) {
 if(!storage || !preview || typeof lock!=='function' || typeof confirmWindow!=='function')throw Error('Conferência incompleta.');
 return lock(async()=>{
  if(await confirmWindow()!==true)throw Error('Janela controlada não confirmada; nenhuma alteração aplicada.');
  const raw=storage.getItem(KEY);if(raw!==preview.raw)throw Error('Os lotes mudaram após a prévia; gere uma nova prévia.');
  const current=JSON.parse(raw);prepararPrevia(current,preview.options);const planned=planejarHistorico(current,preview.options);
  const serialized=JSON.stringify(planned);loadGoogleAdsCampaignBatches({storage:{getItem:()=>serialized}});
  if(storage.getItem(KEY)!==raw)throw Error('Os lotes mudaram durante a conferência; nenhuma alteração aplicada.');
  storage.setItem(KEY,serialized);if(storage.getItem(KEY)!==serialized)throw Error('Resultado incerto; confira antes de repetir.');
  return {destinationId:preview.options.destinationId,sourceId:preview.options.sourceId};
 });
}
