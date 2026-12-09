export function watchLocalBatchChanges(target,{isCentral,refresh,onError}) {
 let running=false,pending=false;
 async function run(){if(running){pending=true;return;}running=true;try{do{pending=false;try{await refresh();}catch(error){onError(error);}}while(pending);}finally{running=false;}}
 const handler=event=>{if(isCentral() && event.key==='hub.google-ads.campaign-creation.batches:v1')void run();};
 target.addEventListener('storage',handler);return ()=>target.removeEventListener('storage',handler);
}
