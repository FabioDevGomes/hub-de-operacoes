(function(global){
  function create({document,reload}){
    let notice=null;
    function show(){
      if(!notice){
        notice=document.createElement('section');notice.setAttribute('role','status');notice.setAttribute('aria-label','Atualização da base');
        notice.style.cssText='position:fixed;right:20px;bottom:20px;z-index:1000;max-width:min(390px,calc(100vw - 40px));padding:16px;border:1px solid #315578;border-radius:12px;background:#102039;color:#e6f1ff;box-shadow:0 12px 35px #0008';
        const title=document.createElement('strong');title.textContent='Base atualizada';
        const text=document.createElement('p');text.textContent='Há dados novos disponíveis nesta aba.';
        const actions=document.createElement('div');actions.style.cssText='display:flex;justify-content:flex-end;gap:8px';
        const close=document.createElement('button');close.type='button';close.className='btn';close.textContent='Fechar';close.addEventListener('click',()=>{notice.hidden=true});
        const update=document.createElement('button');update.type='button';update.className='btn primary';update.textContent='Atualizar página';update.addEventListener('click',reload);
        actions.append(close,update);notice.append(title,text,actions);document.body.append(notice);
      }
      notice.hidden=false;
    }
    function hide(){if(notice)notice.hidden=true}
    return Object.freeze({show,hide});
  }
  global.HubDeferredCaptureNotice=Object.freeze({create});
})(typeof window==='object'?window:globalThis);
