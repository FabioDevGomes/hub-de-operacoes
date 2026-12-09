(function(global){
  function create({isFocused,refresh,showNotice,onError,onSettled}){
    let pending=false,running=false;
    async function flush(){
      if(running||!pending||isFocused())return;
      running=true;
      try{
        while(pending&&!isFocused()){
          pending=false;
          try{await refresh()}catch(error){pending=true;showNotice();onError?.(error);return}
        }
      }finally{running=false;if(!pending)onSettled?.()}
    }
    function mark(){pending=true;if(isFocused())showNotice();else void flush()}
    return Object.freeze({mark,flush,isPending:()=>pending,isRunning:()=>running});
  }
  global.HubDeferredCaptureRefresh=Object.freeze({create});
})(typeof window==='object'?window:globalThis);
