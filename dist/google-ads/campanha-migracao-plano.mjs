import {campaignSetSignature,campaignDeliverySettingsVerified,sharedStepStatus} from '../campaign-delivery/progress-domain.mjs?v=13';
const clone=structuredClone;
const text=x=>String(x??'').trim();
const key=(m,c,n,p)=>JSON.stringify([text(m),text(c),text(n),text(p)]);
const percent=name=>/^\d{2}\/\d{2} - .+ \([^)]+\) (\d+)% - /u.exec(name)?.[1]||'';
export function planejar({deliveryId,batches,copies,expansionBlocked}) {
 if(!text(deliveryId)||!Array.isArray(batches)||!Array.isArray(copies)||typeof expansionBlocked!=='boolean')throw Error('Entrada inválida');
 const bs=batches.filter(b=>b?.formSnapshot?.__hub_campaign_delivery_source?.deliveryId===deliveryId),cs=copies.filter(c=>c?.data?.deliveryId===deliveryId);
 if(bs.length!==1||cs.length!==1)throw Error('Lote ou cópia ambíguos');
 const b=bs[0],s=cs[0],d=s.data;
 if(!text(b.id)||!text(s.batchId)||(text(b.draftId)&&b.draftId!==s.batchId)||!Number.isFinite(Date.parse(b.updatedAt)))throw Error('Identidade ou data incompatível');
 const sig=campaignSetSignature(b.campaigns);if(!sig)throw Error('Campanhas inválidas ou duplicadas');
 if(b.campaigns.some(c=>!/^\d{10}$/.test(text(c.managerCustomerId))||!/^\d{10}$/.test(text(c.customerId))||!/^[1-9]\d{0,19}$/.test(text(c.adGroupId))||!percent(text(c.campaignName))))throw Error('Campanha sem identidade completa');
 const prior=d.createdCampaigns;
 if(prior!==undefined&&!Array.isArray(prior))throw Error('Campanhas centrais inválidas');
 if(prior?.length){
   if(campaignSetSignature(prior)!==sig || d.localBatchProvenance?.batchId!==b.id || d.workflowStatus?.campaignSet!==sig)throw Error('Conjunto central divergente');
   if(JSON.stringify(d.localBatchProvenance?.capturedBatch)!==JSON.stringify(b) || JSON.stringify(prior)!==JSON.stringify(b.campaigns) || d.workflowStatus.expansionBlocked!==expansionBlocked)throw Error('Histórico ou estado do lote divergiu da cópia central');
   return {changed:false,data:clone(d)};
 }
 if(d.workflowStatus!=null||d.localBatchProvenance!=null)throw Error('Confirmações ou proveniência existentes');
 const entries=d.preview?.entries;
 if(!Array.isArray(entries)||entries.length!==b.campaigns.length||entries.some(e=>e.state!=='previewed'||!Array.isArray(e.creationAttempts)||e.creationAttempts.length))throw Error('Prévia divergente ou com tentativas');
 const planned=entries.map(e=>key(e.managerCustomerId,e.customerId,e.campaignName,e.percent)), actual=b.campaigns.map(c=>key(c.managerCustomerId,c.customerId,c.campaignName,percent(c.campaignName)));
 if(new Set(planned).size!==planned.length||new Set(actual).size!==actual.length||planned.some(k=>!actual.includes(k)))throw Error('MCC, conta, nome ou faixa divergem');
 const workflowStatus={batchId:b.id,campaignSet:sig,shared:sharedStepStatus(b),campaignSettings:b.campaigns.every(campaignDeliverySettingsVerified),expansionBlocked,updatedAt:b.updatedAt};
 return {changed:true,data:{...clone(d),createdCampaigns:clone(b.campaigns),workflowStatus,localBatchProvenance:{batchId:b.id,capturedBatch:clone(b)}}};
}
// Apenas simulador: a fronteira de produção ainda precisa proteger ambas as fontes.
export function gravarIsolado(store,expected,plan){
 if(store.revision!==expected.revision||JSON.stringify(store.snapshot)!==expected.snapshot||JSON.stringify(store.batch)!==expected.batch)throw Error('Fonte alterada; refazer prévia');
 if(!plan.changed)return clone(store);
 return {...clone(store),revision:store.revision+1,snapshot:{...clone(store.snapshot),data:clone(plan.data)}};
}
