(function(global){
  'use strict';
  const prefix='hub:bulk-performance:v1:',maxRecords=100,stages=new Set(['gravar-diario','atualizar-status','publicar-indicador','receber-pendente','receber-indicador','receber-concluido','agrupar-aviso','sincronizar-diario-lote','reler-base','atualizar-tela']);
  for(const name of ['contexto','resumo-api','dom'])stages.add('status-'+name);
  for(const [area,names] of Object.entries({'operationalDatabase':['cache-hit','manifest-projection','google-ads-api-projection','build-total'],'api-projection':['normalize','prepare-bindings','apply-diary','project-manifest'],'derivedContext':['cache-hit','operational-database','campaign-state-mapping','snapshot-index','diary-index-and-sort','sales-index','campaign-number-issues','diary-totals','sale-adjustments','operational-totals','build-total']}))for(const name of names)stages.add(`status-${area}-${name}`);
  const tabId=global.crypto?.randomUUID?.()||`${Date.now()}-${Math.random().toString(36).slice(2)}`,active=new Map(),pending=new Map();
  let storage;try{storage=global.localStorage}catch{}
  function save(record){const previous=record.savedAt;record.savedAt=new Date().toISOString();try{storage.setItem(prefix+record.id+':'+tabId,JSON.stringify(record));return true}catch{if(previous)record.savedAt=previous;else delete record.savedAt;record.unavailable=true;return false}}
  function visibility(){const value=global.document?.visibilityState;return value==='visible'||value==='hidden'?value:'desconhecida'}
  function begin(id,role,kind){
    if(typeof id!=='string'||!id||!storage)return false;
    try{let count=0;for(let i=0;i<storage.length;i++)if(storage.key(i)?.startsWith(prefix))count++;if(count>=maxRecords)return false}catch{return false}
    const record={format:'hub-bulk-auto-performance-v1',id,role,kind:['cpa','budget','combined'].includes(kind)?kind:'desconhecido',startedAt:new Date().toISOString(),status:'em andamento',stages:{}};
    if(role==='snapshots')record.lifecycle={startedAt:record.startedAt,startVisibility:visibility(),noticeCount:0,groupedCount:0,syncState:'em andamento'};
    if(!save(record))return false;active.set(id,record);return true;
  }
  function record(stage,durationMs,extra={}){
    try{global.HubBulkPerformanceDiagnostics?.record(stage,durationMs,extra)}catch{}
    if(!stages.has(stage)||!Number.isFinite(durationMs)||durationMs<0)return;
    let id=extra.batchId;if(!id){if(stage!=='sincronizar-diario-lote')return;const candidates=[...active.keys()];if(candidates.length!==1)return;id=candidates[0]}
    const item=active.get(id);if(!item)return;if(item.lifecycle&&(stage==='agrupar-aviso'||stage==='receber-indicador')){item.lifecycle.noticeCount++;if(stage==='agrupar-aviso')item.lifecycle.groupedCount++;item.lifecycle.lastNoticeAt=new Date().toISOString();item.lifecycle.lastNoticeVisibility=visibility()}const key=stage+(extra.view?':'+extra.view:'');const stats=item.stages[key]||{count:0,totalMs:0,maxMs:0};stats.count++;stats.totalMs=Math.round((stats.totalMs+durationMs)*100)/100;stats.maxMs=Math.max(stats.maxMs,Math.round(durationMs*100)/100);item.stages[key]=stats;
    if(!pending.has(id)){const timer=global.setTimeout(()=>{pending.delete(id);save(item)},5000);pending.set(id,timer)}
  }
  function endReceived(id){const item=active.get(id);if(!item?.lifecycle)return;item.lifecycle.endReceivedAt=new Date().toISOString();item.lifecycle.endVisibility=visibility();item.lifecycle.syncState='aguardando sincronização';save(item)}
  function end(id,result){const item=active.get(id);if(!item)return;item.status=item.lifecycle&&result?.syncPending?'aguardando sincronização':result?.counts?.confirmation_required?'aguardando confirmação':result?.interrupted||result?.counts?.uncertain||(item.kind==='combined'&&(result?.counts?.changed||result?.counts?.not_run||result?.counts?.warning||result?.counts?.failed))?'interrompido':'concluído';item.endedAt=new Date().toISOString();if(item.lifecycle)item.lifecycle.syncState=result?.syncPending?'aguardando sincronização':'concluída';if(result?.counts){const keys=['success','warning','failed','uncertain','not_run','confirmation_required'];if(item.kind==='combined'){keys.push('processed','changed');item.countsUnit='campanhas'}item.counts=Object.fromEntries(keys.map(key=>[key,Math.max(0,Number(result.counts[key])||0)]))}save(item);global.setTimeout(()=>{const timer=pending.get(id);if(timer){global.clearTimeout(timer);pending.delete(id)}save(item);active.delete(id)},5000)}
  function exportReport(){const items=[];try{for(let i=0;i<storage.length;i++){const key=storage.key(i);if(key?.startsWith(prefix)){try{items.push(JSON.parse(storage.getItem(key)))}catch{}}}}catch{}const ended=new Set(items.filter(item=>item.role==='executor'&&item.endedAt).map(item=>item.id));for(const item of items)if(item.lifecycle&&!item.lifecycle.endReceivedAt&&ended.has(item.id))item.lifecycle.syncState='sem encerramento registrado';return{format:'hub-bulk-auto-performance-export-v1',scope:'resumos locais por aba; tempos decorridos, não tempo de CPU',items}}
  function download(){const blob=new Blob([JSON.stringify(exportReport(),null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='diagnostico-lotes-local.json';a.click();global.setTimeout(()=>URL.revokeObjectURL(url),1000)}
  global.HubBulkAutoPerformance=Object.freeze({begin,record,endReceived,end,exportReport,download,isAvailable:id=>Boolean(active.get(id)&&!active.get(id).unavailable),get enabled(){return active.size>0||Boolean(global.HubBulkPerformanceDiagnostics)}});
})(typeof window==='object'?window:globalThis);
