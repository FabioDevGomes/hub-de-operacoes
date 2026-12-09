import { appendImageVerification } from './google-ads-image-manual-verification.mjs';
import { conferirMigracao } from './campanha-conferencia-migracao.mjs';
const BATCHES = 'hub.google-ads.campaign-creation.batches:v1';
const PREFIX = 'hub:campaign-snapshot:v1:';

// Called while the existing per-batch browser lock is held. No Google Ads calls.
export async function saveImageVerificationCoherently({request,storage,batchId,event}) {
  const raw = storage.getItem(BATCHES);
  if (!raw) throw Error('Lote local indisponível.');
  const local = JSON.parse(raw);
  const matches = local.batches.filter(b => b.id === batchId);
  if (matches.length !== 1) throw Error('Lote local ambíguo.');
  const batch = matches[0], deliveryId = batch.formSnapshot?.__hub_campaign_delivery_source?.deliveryId;
  const read = await request('/transaction/read', {operations:[{type:'local_get',input:{key:BATCHES}},{type:'local_list',input:{prefix:PREFIX,offset:0,limit:100}}]});
  if (!Number.isSafeInteger(read?.revision) || read.results?.length !== 2 || read.results.some(x=>x.revision!==read.revision)) throw Error('Leitura central inconsistente.');
  const [row,list] = read.results;
  if (!Array.isArray(list.records) || list.nextOffset !== null) throw Error('Lista central incompleta.');
  const copies = list.records.map(x=>JSON.parse(x.value)).filter(x=>x.data?.deliveryId===deliveryId && x.data?.localBatchProvenance?.batchId===batchId);
  if (copies.length !== 1 || row.state !== 'present') throw Error('Cópia central do lote não encontrada ou ambígua.');
  const central = JSON.parse(row.value), copy = copies[0];
  if (conferirMigracao({local,central,copia:copy,deliveryId,batchId}).status !== 'convergente') throw Error('As cópias do lote divergiram; nenhuma confirmação foi gravada.');
  const nextBatch = appendImageVerification(batch,event);
  if (nextBatch === batch) return {changed:false};
  const nextLocal = {...local,batches:local.batches.map(b=>b.id===batchId?nextBatch:b)};
  const nextCentral = {...central,batches:central.batches.map(b=>b.id===batchId?nextBatch:b)};
  if (storage.getItem(BATCHES)!==raw) throw Error('Lote local mudou; nenhuma confirmação foi gravada.');
  await request('/transaction',{expectedRevision:read.revision,operations:[{type:'local_put',input:{key:BATCHES,value:JSON.stringify(nextCentral),expectedState:'present',expectedValue:row.value}}]});
  if (storage.getItem(BATCHES)!==raw) throw Error('A confirmação foi salva na base central, mas o lote local mudou; revisão necessária.');
  try { storage.setItem(BATCHES,JSON.stringify(nextLocal)); } catch { throw Error('A confirmação foi salva na base central, mas não no navegador; revisão necessária.'); }
  if (storage.getItem(BATCHES)!==JSON.stringify(nextLocal)) throw Error('Lote local mudou após o registro; revisão necessária.');
  return {changed:true};
}
