import { createLifecycleStore, LIFECYCLE_PREFIX, LIFECYCLE_STATUSES } from './lifecycle-store.mjs';

export function mountDeliveryLifecycle(root, {afterSave = async () => {}} = {}) {
  const select=root.querySelector('[data-lifecycle-select]'), save=root.querySelector('[data-lifecycle-save]'), reload=root.querySelector('[data-lifecycle-reload]'), state=root.querySelector('[data-lifecycle-state]'), message=root.querySelector('[data-lifecycle-message]');
  let id=null, mode=null, store=null, snapshot=null, token=0, busy=false;
  function controls() { select.disabled=!snapshot||busy; save.disabled=!snapshot||busy||!select.value||select.value===snapshot.history.at(-1)?.status; reload.disabled=!id||busy; }
  function display() {
    const last=snapshot?.history.at(-1);
    select.value=last?.status||'';
    state.textContent=last ? `${LIFECYCLE_STATUSES[last.status]} · registrada em ${new Date(last.updatedAtUtc).toLocaleString('pt-BR')}` : 'Não definida';
    controls();
  }
  async function load() {
    const current=++token, currentId=id;
    snapshot=null; message.textContent=''; state.textContent=id?'Carregando…':'Selecione uma entrega.'; controls();
    if (!id) return;
    try { const loaded=await store.read(currentId); if (current!==token) return; snapshot=loaded; display(); }
    catch(error) { if (current!==token) return; state.textContent='Indisponível'; message.textContent=error.message; controls(); }
  }
  select.addEventListener('change',controls);
  reload.addEventListener('click',load);
  save.addEventListener('click',async()=>{
    if(!snapshot||busy) return;
    const before=snapshot, current=token, chosen=select.value;
    busy=true; message.textContent='Salvando…'; controls();
    try {
      const saved=await store.save(before,chosen);
      if(current===token) { snapshot=saved; message.textContent='Situação salva no Hub.'; display(); }
      try { await afterSave(); } catch { if(current===token) message.textContent='Situação salva; atualize a tela para sincronizar os demais dados.'; }
    } catch(error) { if(current===token) { snapshot=null; state.textContent='Atualização necessária'; message.textContent=error.message; } }
    finally { busy=false; controls(); }
  });
  globalThis.addEventListener('storage',event=>{if(!mode && id && event.key===LIFECYCLE_PREFIX+id) void load();});
  return {show(nextId,central) { if(id===nextId && mode===central) return; id=nextId; mode=central; store=createLifecycleStore({central}); void load(); }};
}
