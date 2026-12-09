// Request builders only: authentication and transport remain the caller's responsibility.
function validDate(value){if(!/^\d{4}-\d{2}-\d{2}$/.test(String(value)))return false;const d=new Date(value+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===value}
export function buildGa4PresellReports({hostname,startDate,endDate}={}){
  const host=String(hostname||'').trim().toLowerCase();
  if(!/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host))throw Error('Domínio da pré-sell inválido.');
  if(!validDate(startDate)||!validDate(endDate)||startDate>endDate)throw Error('Período inválido.');
  const dimensionFilter={filter:{fieldName:'hostName',stringFilter:{matchType:'EXACT',value:host,caseSensitive:false}}};
  const base={dateRanges:[{startDate,endDate}],dimensionFilter,returnPropertyQuota:true};
  return {requests:[{...base,dimensions:[{name:'hostName'}],metrics:[{name:'sessions'},{name:'engagedSessions'},{name:'screenPageViews'}]},{...base,dimensions:[{name:'deviceCategory'}],metrics:[{name:'sessions'}]}]};
}
export function parseGa4PresellReports(response){
  if(!Array.isArray(response?.reports)||response.reports.length!==2)throw Error('Relatório GA4 incompleto.');
  const [summary,devices]=response.reports;
  if(summary?.metadata?.dataLossFromOtherRow||devices?.metadata?.dataLossFromOtherRow)throw Error('Relatório GA4 agregado: os detalhes estão incompletos.');
  const number=v=>{const raw=String(v??'');if(!/^\d+$/.test(raw))throw Error('Métrica GA4 inválida.');const n=Number(raw);if(!Number.isSafeInteger(n))throw Error('Métrica GA4 inválida.');return n};
  const totals={sessions:0,engagedSessions:0,pageViews:0};
  for(const row of summary.rows||[]){if(row.metricValues?.length!==3)throw Error('Relatório GA4 incompleto.');totals.sessions+=number(row.metricValues[0].value);totals.engagedSessions+=number(row.metricValues[1].value);totals.pageViews+=number(row.metricValues[2].value)}
  const byDevice=(devices.rows||[]).map(row=>{if(row.dimensionValues?.length!==1||row.metricValues?.length!==1)throw Error('Relatório GA4 incompleto.');return {device:String(row.dimensionValues[0].value||''),sessions:number(row.metricValues[0].value)}});
  return {...totals,byDevice,thresholded:Boolean(summary.metadata?.subjectToThresholding||devices.metadata?.subjectToThresholding)};
}
