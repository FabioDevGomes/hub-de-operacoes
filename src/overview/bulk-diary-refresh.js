(function(global){
  'use strict';
  function create({refresh,onError=()=>{},setTimer=setTimeout,clearTimer=clearTimeout,maxDelayMs=60000}={}){
    const batches=new Set();let revision=0,applied=0,timer=null,inFlight=null;
    function schedule(){if(timer!==null||revision===applied)return;timer=setTimer(()=>{timer=null;void flush().catch(onError)},maxDelayMs)}
    function mark(id){if(!batches.has(id))return false;revision++;schedule();return true}
    function begin(id){if(typeof id==='string'&&id)batches.add(id)}
    async function flush(){
      if(timer!==null){clearTimer(timer);timer=null}
      if(inFlight)return inFlight.then(()=>revision!==applied?flush():undefined);
      if(revision===applied)return;
      inFlight=(async()=>{while(revision!==applied){const target=revision;await refresh();applied=target}})();
      try{await inFlight}catch(error){schedule();throw error}finally{inFlight=null}
    }
    function end(id){if(!batches.delete(id))return Promise.resolve();return flush().catch(onError)}
    return Object.freeze({begin,mark,end,flush,get pending(){return revision!==applied},get revision(){return revision}});
  }
  function createStatusGroup({refresh,onError=()=>{},setTimer=setTimeout,clearTimer=clearTimeout,retryDelayMs=5000}={}){
    const batches=new Set();let pending=false,timer=null,lastBatchId='';
    function schedule(){if(timer!==null||!pending||batches.size)return;timer=setTimer(()=>{timer=null;flush()},retryDelayMs)}
    function flush(){if(!pending||batches.size)return;if(timer!==null){clearTimer(timer);timer=null}try{refresh(lastBatchId);pending=false}catch(error){try{onError(error)}catch{}schedule()}}
    function begin(id){if(typeof id==='string'&&id)batches.add(id)}
    function mark(id){if(!batches.has(id))return false;pending=true;lastBatchId=id;return true}
    function end(id){if(!batches.delete(id))return;if(pending)lastBatchId=id;flush()}
    return Object.freeze({begin,mark,end,flush,get pending(){return pending}});
  }
  global.HubBulkDiaryRefresh=Object.freeze({create,createStatusGroup});
})(typeof window==='object'?window:globalThis);
