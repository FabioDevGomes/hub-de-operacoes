export function createOrganicImageController({createUrl,revokeUrl,loadImage,show,status}) {
  let current=null, generation=0, disposed=false;
  async function select(file) {
    const request=++generation;
    if(!file) return;
    if(!['image/png','image/jpeg','image/webp'].includes(file.type) || !Number.isFinite(file.size) || file.size<=0 || file.size>5*1024*1024) {status('Selecione PNG, JPEG ou WebP de até 5 MB.');return;}
    let url;
    try { url=createUrl(file); await loadImage(url); if(disposed || request!==generation){revokeUrl(url);return;} const previous=current; current=url; show(url); if(previous)revokeUrl(previous); status('Imagem carregada somente para esta prévia.'); }
    catch {if(url)revokeUrl(url); if(!disposed && request===generation)status('Não foi possível ler a imagem. A anterior foi preservada.');}
  }
  function dispose(){disposed=true;generation++;if(current){revokeUrl(current);current=null;}}
  return {select,dispose};
}
export function mountOrganicCardImage(root, product) {
 const input=root.querySelector('#organicImageInput'),img=root.querySelector('#organicImagePreview'),placeholder=root.querySelector('#organicImagePlaceholder'),statusNode=root.querySelector('#organicImageStatus');
 if(!input||!img||!placeholder||!statusNode)return false;
 img.alt='Imagem de '+String(product||'produto');
 const controller=createOrganicImageController({createUrl:file=>URL.createObjectURL(file),revokeUrl:url=>URL.revokeObjectURL(url),loadImage:url=>new Promise((resolve,reject)=>{const probe=new Image();probe.onload=()=>resolve();probe.onerror=()=>reject(Error('imagem inválida'));probe.src=url;}),show:url=>{img.src=url;img.hidden=false;placeholder.hidden=true},status:text=>{statusNode.textContent=text}});
 input.addEventListener('change',()=>{const file=input.files?.[0];input.value='';void controller.select(file)});
 window.addEventListener('pagehide',()=>controller.dispose(),{once:true});
 return true;
}
