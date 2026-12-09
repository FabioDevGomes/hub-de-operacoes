export function mountClaritySettings(host, {fetchImpl=fetch}={}) {
  host.innerHTML = `<h3>Microsoft Clarity</h3><p class="copy-ficha-note" data-clarity-status role="status" aria-live="polite">Clarity: consultando configuração…</p><details class="presell-resource-config"><summary>Configurar</summary><p class="copy-ficha-note">Configuração global usada nas novas páginas geradas pelo Hub.</p><div class="copy-ficha-field"><label for="clarity-project-id">ID do projeto Clarity</label><input class="copy-ficha-input" id="clarity-project-id" data-clarity-id type="text" maxlength="64" autocomplete="off" spellcheck="false" placeholder="ID do projeto"></div><label><input type="checkbox" data-clarity-enabled> Incluir Clarity nas novas pré-sells</label><div class="copy-ficha-actions"><button type="button" class="copy-ficha-btn" data-clarity-save>Salvar configuração</button></div><p class="copy-ficha-note" data-clarity-feedback role="status" aria-live="polite"></p><p class="copy-ficha-note"><a href="https://clarity.microsoft.com/" target="_blank" rel="noopener noreferrer">Abrir painel do Clarity</a></p></details>`;
  const find = s => host.querySelector(s), status=find('[data-clarity-status]'), feedback=find('[data-clarity-feedback]'), input=find('[data-clarity-id]'), enabled=find('[data-clarity-enabled]'), save=find('[data-clarity-save]');
  let ready=false;
  const display = settings => { input.value=settings.projectId; enabled.checked=settings.enabled; status.textContent=settings.enabled && settings.projectId ? `● Configurado · projeto ${settings.projectId} · tag será incluída` : '● Não configurado ou desativado'; status.setAttribute?.('data-state',settings.enabled && settings.projectId ? 'ok' : 'pending'); };
  async function request(method, body) {
    const response=await fetchImpl('/api/presell/clarity-settings',{method, ...(body ? {headers:{'content-type':'application/json'},body:JSON.stringify(body)} : {})});
    const value=await response.json(); if(!response.ok || value.ready===false)throw new Error(value.error||'Não foi possível acessar a configuração.'); return value;
  }
  save.disabled=true;
  request('GET').then(value=>{display(value);ready=true;save.disabled=false;}).catch(error=>{status.textContent='Clarity: configuração indisponível';feedback.textContent=error.message;});
  save.addEventListener('click',async()=>{
    if(!ready)return;
    const projectId=input.value.trim();
    if((projectId && !/^[A-Za-z0-9]{1,64}$/.test(projectId)) || (enabled.checked && !projectId)){feedback.textContent='Informe um ID com letras e números; não cole a tag ou uma URL.';return;}
    save.disabled=true;feedback.textContent='Salvando…';
    try{const value=await request('POST',{projectId,enabled:enabled.checked});display(value);feedback.textContent='Configuração global salva.';}
    catch(error){feedback.textContent=error.message;}finally{save.disabled=false;}
  });
}
