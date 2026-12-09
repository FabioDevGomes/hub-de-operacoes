import {comparePreview} from './organico-recovery.mjs?v=3';

export function mountStorefrontHostingerCheck(root,deps){
 const button=root.querySelector('#storefrontHostingerCheck'),status=root.querySelector('#storefrontHostingerStatus');
 if(!button||!status)return false;
 button.addEventListener('click',async()=>{
  button.disabled=true;status.textContent='Conferindo homepage e destino na Hostinger…';
  try{
   const before=await deps.latestCandidate();
   if(before?.status!=='present'||(await comparePreview(before,deps)).state!=='current'){status.textContent='Prepare uma homepage atualizada antes de conferir o destino.';return}
   const result=await deps.checkHostinger();
   const after=await deps.latestCandidate();
   if(after?.version!==before.version||(await comparePreview(after,deps)).state!=='current'||result.version&&result.version!==before.version){status.textContent='Os dados mudaram durante a consulta. Prepare ou confira novamente.';return}
   if(result.status==='clear')status.textContent=`Nenhum conflito encontrado para ${result.fileCount} arquivo(s) na raiz de ${result.domain}. Os links dos produtos ainda precisam ser verificados. A consulta não reserva o destino.`;
   else if(result.status==='conflict')status.textContent=`Arquivos ou caminhos existentes: ${result.conflicts.join(', ')}. Eles serão preservados; revise o destino antes de publicar.`;
   else status.textContent=result.message||'Não foi possível confirmar o destino na Hostinger.';
  }catch{status.textContent='Não foi possível concluir a conferência. Verifique a conexão e tente novamente.'}
  finally{button.disabled=false}
 });return true;
}
