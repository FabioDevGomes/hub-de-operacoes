(function(global){
  if(new URLSearchParams(global.location?.search||'').get('bulkPerf')!=='1')return;
  const events=[],limit=2000,channel=typeof BroadcastChannel==='function'?new BroadcastChannel('hub-bulk-perf-diagnostics'):null;
  const view=new URLSearchParams(global.location.search).get('view')||'totals';
  function save(event){events.push(event);if(events.length>limit)events.shift()}
  if(channel)channel.onmessage=event=>{if(event.data?.source==='hub-bulk-perf')save(event.data.sample)};
  function record(stage,durationMs,extra={}){
    if(!Number.isFinite(durationMs))return;
    const sample={stage,durationMs:Math.round(durationMs*100)/100,view,visibility:document.visibilityState,at:new Date().toISOString(),...extra};
    try{save(sample);channel?.postMessage({source:'hub-bulk-perf',sample})}catch{}
  }
  global.HubBulkPerformanceDiagnostics=Object.freeze({record});
  function addPanel(){
    const panel=document.createElement('div');panel.style.cssText='position:fixed;bottom:8px;right:8px;z-index:99999;background:#14263e;color:#fff;padding:8px;border:1px solid #77a9c7;border-radius:6px;font:12px sans-serif';
    const label=document.createElement('span');label.textContent='Diagnóstico do lote ativo ';const button=document.createElement('button');button.textContent='Baixar tempos';button.onclick=()=>{const blob=new Blob([JSON.stringify({format:'hub-bulk-performance-v1',scope:'abas instrumentadas abertas simultaneamente; tempos de relógio, não uso de CPU',events},null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='diagnostico-lote.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};panel.append(label,button);document.body.append(panel);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',addPanel,{once:true});else addPanel();
})(window);
