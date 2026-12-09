(function(global){
  'use strict';
  function create({refresh,onError=()=>{},setTimer=setTimeout,clearTimer=clearTimeout,delayMs=75,retryMs=5000}={}){
    let pending=null,timer=null,running=false;
    function merge(flags){pending={diary:Boolean(pending?.diary||flags.diary),history:Boolean(pending?.history||flags.history)}}
    function schedule(delay){if(timer!==null||running||!pending)return;timer=setTimer(()=>{timer=null;void flush()},delay)}
    async function flush(){
      if(running||!pending)return;
      if(timer!==null){clearTimer(timer);timer=null}
      running=true;const current=pending;pending=null;
      try{await refresh(current)}catch(error){merge(current);try{onError(error)}catch{}running=false;schedule(retryMs);return}
      running=false;schedule(0);
    }
    function mark(id,type){
      if(typeof id!=='string'||!id||!['diary-observation-updated','google-ads-pause-history-updated'].includes(type))return false;
      merge({diary:type==='diary-observation-updated',history:type==='google-ads-pause-history-updated'});schedule(delayMs);return true;
    }
    return Object.freeze({mark,flush,get pending(){return Boolean(pending)||running}});
  }
  global.HubPauseRemoteRefresh=Object.freeze({create});
})(typeof window==='object'?window:globalThis);
