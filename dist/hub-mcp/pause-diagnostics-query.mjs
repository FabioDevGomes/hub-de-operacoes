export function queryPauseDiagnostics(events, args = {}, now = Date.now()) {
  const allowed = ['limit','offset','start_time','end_time','evaluation_id','type'];
  if (!args || typeof args !== 'object' || Array.isArray(args) || Object.keys(args).some(k=>!allowed.includes(k))) throw new Error('Parâmetros de diagnóstico inválidos.');
  const limit=args.limit??100, offset=args.offset??0;
  if (!Number.isInteger(limit)||limit<1||limit>100||!Number.isInteger(offset)||offset<0) throw new Error('Paginação inválida: limite de 1 a 100 e deslocamento não negativo.');
  const parse=(value)=>{if(value===undefined)return null;if(typeof value!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$/.test(value)||!Number.isFinite(Date.parse(value)))throw new Error('Horário inválido; informe ISO 8601 com fuso.');return Date.parse(value)};
  const start=parse(args.start_time),end=parse(args.end_time);
  if(start!==null&&end!==null&&start>end)throw new Error('Período inválido.');
  for(const key of ['evaluation_id','type'])if(args[key]!==undefined&&(typeof args[key]!=='string'||!args[key]||args[key].length>128))throw new Error('Filtro inválido.');
  const unique=new Map();for(const event of events){const at=Date.parse(event?.at);if(!Number.isFinite(at)||at<now-48*3600000)continue;unique.set(event.eventId||JSON.stringify(event),event)}
  const all=[...unique.values()].filter(e=>{const t=Date.parse(e.at);return(start===null||t>=start)&&(end===null||t<=end)&&(!args.evaluation_id||e.evaluationId===args.evaluation_id)&&(!args.type||e.type===args.type)}).sort((a,b)=>String(b.at).localeCompare(String(a.at))||String(b.eventId||'').localeCompare(String(a.eventId||'')));
  return {matchedCount:all.length,offset,returnedCount:Math.min(limit,Math.max(0,all.length-offset)),nextOffset:offset+limit<all.length?offset+limit:null,events:all.slice(offset,offset+limit)};
}
