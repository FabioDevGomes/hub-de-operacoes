export function buildPauseStatus({events,coordination,storage,sources,now=Date.now()}) {
  const unique=new Map();for(const e of events||[]){const t=Date.parse(e?.at);if(Number.isFinite(t)&&t>=now-48*3600000)unique.set(e.eventId||JSON.stringify(e),e)}
  const ordered=[...unique.values()].sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
  const latest=(...types)=>ordered.find(e=>types.includes(e.type))||null;
  const latestStart=latest('coordinated-pause-start'), latestFinish=latest('coordinated-pause-finished');
  const newest=[latestStart,latestFinish].filter(Boolean).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at))[0]||null;
  const evaluation=newest?{id:newest.evaluationId||null,at:newest.at,event:newest.type,outcome:newest.type==='coordinated-pause-finished'?(newest.outcome||'unknown'):'started'}:null;
  let coordinationStatus='indisponível';
  if(coordination)coordinationStatus=coordination.running?(coordination.phase==='preflight'?'em andamento ou interrompida':'em andamento ou bloqueada'):coordination.pending?'pendente':'livre';
  const used=storage?.localStorage?.totalCharacters,limit=storage?.localStorage?.estimatedLimitCharacters;
  const space=Number.isFinite(used)&&Number.isFinite(limit)?{usedCharacters:used,estimatedLimitCharacters:limit,estimatedRemainingCharacters:Math.max(0,limit-used),estimatedUsedPercent:Math.round(1000*used/limit)/10}:null;
  return {createdAt:new Date(now).toISOString(),coordination:coordination?{status:coordinationStatus,...coordination}:null,lastEvaluation:evaluation,lastCapture:latest('capture-saved'),lastPauseResponse:latest('campaign-pause-api-response'),lastPauseFailure:latest('campaign-pause-failed'),storage:space,sources,limitations:['Eventos cobrem somente as últimas 48 horas disponíveis; outras abas podem manter eventos apenas em memória.','Coordenação livre não comprova que uma avaliação recente foi executada; um registro em andamento não prova bloqueio.','Dados locais não confirmam o estado atual no Google Ads; espaço é estimado.']};
}
