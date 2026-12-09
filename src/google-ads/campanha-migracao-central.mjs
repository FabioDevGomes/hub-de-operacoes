import {planejar} from './campanha-migracao-plano.mjs';
const BATCHES='hub.google-ads.campaign-creation.batches:v1',PREFIX='hub:campaign-snapshot:v1:';
const expected=(key,raw,value)=>({type:'local_put',input:{key,value,expectedState:raw===null?'absent':'present',...(raw===null?{}:{expectedValue:raw})}});

// Adaptador isolado: request e storage são injetados. Sem rede própria ou efeitos implícitos.
export async function migrar({request,storage,deliveryId,batchId,snapshotId,expansionBlocked,now}) {
 if(typeof request!=='function'||typeof storage?.getItem!=='function'||!Number.isFinite(Date.parse(now)))throw Error('Entrada inválida');
 const localRaw=storage.getItem(BATCHES);if(typeof localRaw!=='string')throw Error('Lote local indisponível');
 const local=JSON.parse(localRaw),batch=(local.batches||[]).find(b=>b.id===batchId);if(!batch)throw Error('Lote não encontrado');
 const key=PREFIX+snapshotId,result=await request('/transaction/read',{operations:[{type:'local_get',input:{key:BATCHES}},{type:'local_get',input:{key}},{type:'delivery_get',input:{id:deliveryId}},{type:'local_list',input:{prefix:PREFIX,offset:0,limit:100}}]});
 if(!Number.isSafeInteger(result?.revision)||result.results?.length!==4||result.results.some(x=>x.revision!==result.revision))throw Error('Leitura central inconsistente');
 const [batchRow,copyRow,deliveryRow,listRow]=result.results;
 if(!Array.isArray(listRow.records)||listRow.nextOffset!==null)throw Error('Lista central incompleta');
 if(copyRow.state!=='present'||deliveryRow.state!=='present'||deliveryRow.value?.id!==deliveryId)throw Error('Entrega ou cópia não encontrada');
 const snapshot=JSON.parse(copyRow.value),centralRaw=batchRow.state==='absent'?null:batchRow.value,central=centralRaw===null?{schemaVersion:1,batches:[]}:JSON.parse(centralRaw);
 if(!Array.isArray(central.batches))throw Error('Lotes centrais inválidos');
 const matches=central.batches.filter(x=>x.id===batchId);if(matches.length>1)throw Error('Lote central duplicado');
 if(matches.length && JSON.stringify(matches[0])!==JSON.stringify(batch))throw Error('Lote central divergente');
 const copies=listRow.records.map(item=>JSON.parse(item.value));
 const plan=planejar({deliveryId,batches:local.batches,copies,expansionBlocked});
 const selected=copies.filter(item=>item?.data?.deliveryId===deliveryId);
 if(selected.length!==1||selected[0].batchId!==snapshotId||JSON.stringify(selected[0])!==JSON.stringify(snapshot))throw Error('Cópia central mudou ou é ambígua');
 if(!plan.changed && matches.length===1)return {changed:false};
 const nextCentral=matches.length?central:{...central,batches:[...central.batches,structuredClone(batch)]};
 const nextSnapshot={...snapshot,savedAt:now,data:plan.data};
 if(storage.getItem(BATCHES)!==localRaw)throw Error('Lote local mudou antes da gravação');
 const commit=await request('/transaction',{expectedRevision:result.revision,operations:[expected(BATCHES,centralRaw,JSON.stringify(nextCentral)),expected(key,copyRow.value,JSON.stringify(nextSnapshot))]});
 if(!Number.isSafeInteger(commit?.revision)||commit.results?.length!==2)throw Error('Resultado central não confirmado');
 if(storage.getItem(BATCHES)!==localRaw)return {changed:true,concurrentLocalChange:true,revision:commit.revision};
 return {changed:true,concurrentLocalChange:false,revision:commit.revision};
}
