export function mountOrganicSiteConfirmation(root,{fetcher=globalThis.fetch}={}) {
 const container=root.querySelector('#organicHostinger');
 if(!container)return false;
 const block=root.createElement('div'), button=root.createElement('button'), status=root.createElement('p');
 button.type='button';button.className='button';button.textContent='Confirmar site na Hostinger';
 status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 block.append(button,status);container.append(block);
 button.addEventListener('click',async()=>{
  button.disabled=true;status.textContent='Consultando o site na Hostinger…';
  try {
   const response=await fetcher('/api/organic/hostinger/site-confirm',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});
   const result=await response.json();
   if(!response.ok)throw Error();
   if(result.status==='confirmed')status.textContent=`Site confirmado: ${result.domain} · conta ${result.account} · raiz ${result.rootDirectory}. A consulta não confirma arquivos, disponibilidade, publicação ou indexação.`;
   else status.textContent=result.message||'Não foi possível confirmar o site e sua raiz.';
  } catch {status.textContent='Não foi possível consultar a Hostinger. Verifique a conexão e tente novamente.'}
  finally {button.disabled=false}
 });
 return true;
}
