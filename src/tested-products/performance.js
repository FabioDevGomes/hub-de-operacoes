(function(global){
  'use strict';
  const requested=new URLSearchParams(global.location?.search||'').get('testedPerf')==='1',events=[],once=new Set();
  const now=()=>global.performance.now();
  function record(stage,start,details={}){if(!requested||!Number.isFinite(start))return;events.push({stage:String(stage),startMs:Math.round(start),durationMs:Math.round(now()-start),...(Number.isFinite(details.count)?{count:details.count}:{}),...(details.cause?{cause:details.cause}:{}),visibility:global.document?.visibilityState||'unknown'});if(events.length>500)events.shift()}
  function measure(stage,fn){if(!requested)return fn();const start=now();try{return fn()}finally{record(stage,start)}}
  function measureAsync(stage,fn){if(!requested)return fn();const start=now();try{return Promise.resolve(fn()).finally(()=>record(stage,start))}catch(error){record(stage,start);throw error}}
  function markOnce(stage,start,details={}){if(!requested||once.has(stage))return;once.add(stage);record(stage,start,details)}
  function download(){const report={format:'hub-produtos-testados-performance-v1',createdAt:new Date().toISOString(),events:[...events]};const url=global.URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'})),link=global.document.createElement('a');link.href=url;link.download='diagnostico-produtos-testados.json';link.click();global.setTimeout(()=>global.URL.revokeObjectURL(url),1000)}
  global.HubTestedProductsPerformance=Object.freeze({enabled:requested,record,measure,measureAsync,markOnce,download});
})(globalThis);
