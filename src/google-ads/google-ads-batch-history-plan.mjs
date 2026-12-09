// Laboratório em memória: não usa dados nem storage do Hub ativo.
const key = c => `${c.managerCustomerId}:${c.customerId}:${c.campaignId}`;
const clone = x => structuredClone(x);
export function planejarHistorico(store, {sourceId,destinationId,deliveryId,now}) {
  if (!store || !Array.isArray(store.batches) || !Number.isFinite(Date.parse(now))) throw Error('Contexto inválido');
  const archives = store.archivedBatches ?? [];
  if (!Array.isArray(archives)) throw Error('Histórico inválido');
  const already = archives.find(a=>a.sourceId===sourceId);
  if (already) {
    const target=store.batches.find(b=>b.id===destinationId), original=already.sourceSnapshot?.campaigns;
    if (already.destinationId !== destinationId || store.batches.some(b=>b.id===sourceId) || !target || !Array.isArray(original) || original.length!==1 || target.campaigns?.filter(c=>key(c)===key(original[0])).length!==1) throw Error('Reconciliação divergente');
    return clone(store);
  }
  const source=store.batches.find(b=>b.id===sourceId), dest=store.batches.find(b=>b.id===destinationId);
  if (!source || !dest || source===dest || source.campaigns?.length!==1 || !dest.campaigns?.length) throw Error('Lotes inválidos');
  if ([source,dest].some(b=>b.formSnapshot?.__hub_campaign_delivery_source?.deliveryId!==deliveryId)) throw Error('Entregas divergentes');
  const all=store.batches.flatMap(b=>b.campaigns || []), incoming=source.campaigns[0];
  if (all.filter(c=>key(c)===key(incoming)).length!==1 || incoming.status!=='PAUSED' || !incoming.adGroupId) throw Error('Campanha ambígua ou não confirmada');
  const srcEvents=source.imageManualVerifications ?? [], dstEvents=dest.imageManualVerifications ?? [];
  if (!Array.isArray(srcEvents)||!Array.isArray(dstEvents)) throw Error('Histórico de imagem inválido');
  const seen=new Map();
  for (const [event,owner] of [...dstEvents.map(event=>[event,dest]),...srcEvents.map(event=>[event,source])]) {
    if (!event?.id) throw Error('Conferência sem identificação');
    if (!owner.campaigns.some(c=>key(c)===key(event))) throw Error('Conferência vinculada a outra campanha');
    if (seen.has(event.id) && JSON.stringify(seen.get(event.id))!==JSON.stringify(event)) throw Error('Conferência conflitante');
    seen.set(event.id,event);
  }
  const result=clone(store), d=result.batches.find(b=>b.id===destinationId);
  result.archivedBatches=[...clone(archives),{sourceId,destinationId,at:now,sourceSnapshot:clone(source),destinationSnapshot:clone(dest)}];
  d.campaigns.push(clone(incoming));
  d.imageManualVerifications=Array.from(seen.values(),clone);
  d.imageUploadConfirmed=false; d.imageUploadConfirmedAccountIds=[]; d.workflowConfirmations={}; d.updatedAt=now;
  result.batches=result.batches.filter(b=>b.id!==sourceId);
  return result;
}
export function consultarHistorico(store,id) {
  const a=(store.archivedBatches || []).find(x=>x.sourceId===id);
  return a ? {readOnly:true,destinationId:a.destinationId,record:clone(a.sourceSnapshot)} : null;
}
export function loteOperacional(store,id) {
  if ((store.archivedBatches||[]).some(x=>x.sourceId===id)) throw Error('Lote histórico: ações bloqueadas');
  const b=store.batches.find(x=>x.id===id); if(!b) throw Error('Lote inexistente'); return clone(b);
}
export async function gravarSobRevisao({read,write,lock,expected,plan}) {
  return lock(async()=>{const actual=await read();if(actual!==expected)throw Error('Dados alterados após prévia');const next=plan(JSON.parse(actual));if(await read()!==actual)throw Error('Alteração concorrente');await write(JSON.stringify(next));return next});
}
