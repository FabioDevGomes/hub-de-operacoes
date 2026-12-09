const digits = value => String(value ?? '').replace(/\D/g, '');
const isoDate = value => {
  const s=String(value??'');
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s+'T00:00:00Z')) && new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
};
const COLUMNS=Object.freeze({investment:'O',impressions:'B',clicks:'C',conversions:'F',conversionValue:'P'});
const numeric = cell => {
  const value=cell?.value;
  if (value==null || typeof value==='boolean' || String(value).trim()==='') return null;
  const n=Number(value); return Number.isFinite(n) ? n : null;
};
const metricSet=()=>Object.fromEntries(Object.keys(COLUMNS).map(key=>[key,{total:null,observed:0}]));
function addMetrics(target,row) {
  for (const [key,column] of Object.entries(COLUMNS)) {
    const value=numeric(row?.celulas?.[column]);
    if(value===null)continue;
    const metric=target[key]; metric.total=(metric.total??0)+value; metric.observed++;
  }
}
export function aggregateDeliveryPerformance(base, linked, statusIndex = null) {
  if(!base || !Array.isArray(base.campanhas) || !Array.isArray(base.diario) || !Array.isArray(linked)) throw Error('Dados de desempenho indisponíveis.');
  const unique=new Map(),invalid=[];
  for(const item of linked) {
    const account=digits(item?.customerId), id=String(item?.campaignId??'').trim(), manager=digits(item?.managerCustomerId);
    if(account.length!==10 || !/^[1-9]\d{0,19}$/.test(id) || (manager && manager.length!==10)) {invalid.push(item);continue;}
    const key=account+':'+id, current=unique.get(key);
    if(!current)unique.set(key,{...item,account,id,manager,duplicateConflict:false});
    else if(current.manager && manager && current.manager!==manager)current.duplicateConflict=true;
    else if(!current.manager)current.manager=manager;
  }
  const matchesFor=item=>base.campanhas.filter(c=>digits(c.conta_id)===item.account && String(c.google_ads_campaign_id??'')===item.id && (!item.manager || !digits(c.mcc_id) || digits(c.mcc_id)===item.manager));
  const internalCounts=new Map();
  for(const item of unique.values()) {
    const matches=matchesFor(item);
    if(!item.duplicateConflict && matches.length===1 && matches[0].id) {
      const id=String(matches[0].id);internalCounts.set(id,(internalCounts.get(id)||0)+1);
    }
  }
  const results=[], allMetrics=metricSet(), dates=[], conflicts=[], statuses={active:0,paused:0,unknown:invalid.length};
  for(const item of unique.values()) {
    const matches=matchesFor(item);
    const entry={name:String(item.campaignName||'Campanha sem nome'),account:item.account,id:item.id,metrics:metricSet(),days:0,state:'sem vínculo'};
    if(item.duplicateConflict || matches.length>1 || matches.some(x=>!x.id || internalCounts.get(String(x.id))>1)) {entry.state='vínculo ambíguo';conflicts.push(entry);results.push(entry);statuses.unknown++;continue;}
    if(matches.length===0) {results.push(entry);statuses.unknown++;continue;}
    const saved=matches[0], snapshotStatus=String(statusIndex?.statuses?.get(String(saved.id))||'').toUpperCase(), observed=String(saved.estado_campanha_observado||'').toUpperCase(), status=String(saved.status||'').toLowerCase();
    if(snapshotStatus==='ENABLED')statuses.active++;else if(snapshotStatus==='PAUSED')statuses.paused++;else if(snapshotStatus==='REMOVED'||observed==='REMOVED')statuses.unknown++;else if(status==='ativa')statuses.active++;else if(status==='pausada')statuses.paused++;else statuses.unknown++;
    const internal=String(matches[0].id), rows=base.diario.filter(row=>String(row?.campanha_id??'')===internal && isoDate(row?.data)), byDate=new Map();
    for(const row of rows) { const group=byDate.get(row.data)||[];group.push(row);byDate.set(row.data,group); }
    let duplicates=0;
    for(const [date,group] of byDate) {
      if(group.length!==1) {duplicates++;continue;}
      const row=group[0];
      if(!Object.values(COLUMNS).some(column=>numeric(row?.celulas?.[column])!==null))continue;
      addMetrics(entry.metrics,row);addMetrics(allMetrics,row);dates.push(date);entry.days++;
    }
    entry.state=duplicates ? 'datas duplicadas excluídas' : entry.days ? 'dados observados' : 'sem dados';
    if(duplicates)conflicts.push(entry);
    results.push(entry);
  }
  dates.sort();
  return {statuses,metrics:allMetrics,campaigns:results,linked:unique.size+invalid.length,withData:results.filter(x=>x.days>0).length,unidentified:invalid.length,conflicts:conflicts.length,period:dates.length?{from:dates[0],to:dates.at(-1)}:null,updatedAt:base.atualizado_em||null};
}

