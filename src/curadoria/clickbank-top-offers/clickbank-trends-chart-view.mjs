import {chartMode} from '../top-performance/guru-media-chart-state.mjs?v=1';
import {sharedChartSource} from '../top-performance/guru-media-shared-chart.mjs?v=1';

export function mountOfferChartView({target, getOffer, getOffers=()=>[], getTrend, onSaved, persist, saveChart}) {
  const wrapper=document.createElement('div');
  wrapper.className='guru-chart-grid';
  wrapper.style.cssText='display:grid;grid-template-columns:minmax(0,1fr);gap:12px;margin:12px 0';
  target.insertAdjacentElement('afterend',wrapper);
  let loadedId='';
  const slots=[['trendsChartImage','Gráfico de tendência',1],['trendsChartImage2','Gráfico de tendência',2]].map(([field,label,number])=>{
    const section=document.createElement('section'), header=document.createElement('div'), title=document.createElement('strong'),button=document.createElement('button'),preview=document.createElement('div'),image=document.createElement('img'),placeholder=document.createElement('span'),status=document.createElement('div');
    const actions=document.createElement('div'),viewButton=document.createElement('button'),dialog=document.createElement('dialog'),dialogImage=document.createElement('img'),closeButton=document.createElement('button'),heading=document.createElement('div'),captured=document.createElement('span'),previewCaptured=document.createElement('time'),chartArea=document.createElement('div');
    section.style.cssText='min-width:0;padding:10px;border:1px solid #29415d;border-radius:10px;background:#0b192d;display:grid;grid-template-columns:minmax(0,29fr) minmax(0,71fr);gap:12px';
    header.style.cssText='display:flex;align-items:flex-start;flex-direction:column;gap:12px;min-width:0';chartArea.style.cssText='position:relative;box-sizing:border-box;flex:0 1 auto;width:calc(50% - 6px);min-width:0;max-width:100%';
    title.textContent=label;button.type='button';button.className='btn';button.textContent=`Colar imagem ${number}`;button.setAttribute('aria-label',`Colar imagem ${number} do gráfico`);
    heading.style.cssText='display:flex;align-items:center;gap:10px;flex-wrap:wrap';captured.style.cssText='font-size:.78rem;font-weight:600;color:#a9c4df';heading.append(title);
    previewCaptured.style.cssText='display:block;min-height:14px;margin-bottom:2px;font-size:.62rem;font-weight:400;line-height:14px;color:#839bb5';
    function showCaptured(offer,mode){const value=offer?.[`${field}CapturedAt`],date=value?new Date(value):null,formatted=mode==='saved'&&date&&Number.isFinite(date.getTime())?new Intl.DateTimeFormat('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}).format(date):'';captured.textContent=mode==='saved'?(formatted?`Capturada em ${formatted}`:'Data da captura indisponível'):'';previewCaptured.textContent=formatted;if(formatted)previewCaptured.dateTime=date.toISOString();else previewCaptured.removeAttribute('datetime')}
    actions.style.cssText='display:flex;align-items:flex-start;flex-direction:column;gap:6px';viewButton.type='button';viewButton.className='btn';viewButton.textContent=`Ampliar imagem ${number}`;viewButton.disabled=true;for(const control of [viewButton,button])control.style.cssText='padding:6px 9px;font-size:.75rem;min-height:30px';
    dialog.setAttribute('aria-label','Imagem ampliada do gráfico');dialog.style.cssText='box-sizing:border-box;width:min(96vw,1400px);max-width:96vw;max-height:95vh;padding:12px;background:#0b192d;color:#dbe8f8;border:0;border-radius:10px;overflow:auto';
    dialogImage.style.cssText='display:block;max-width:100%;max-height:calc(95vh - 80px);width:auto;height:auto;margin:0 auto;object-fit:contain';dialogImage.alt='Gráfico de tendência ampliado';
    closeButton.type='button';closeButton.className='btn';closeButton.textContent='Fechar';closeButton.style.cssText='display:block;margin:10px 0 0 auto';closeButton.addEventListener('click',()=>dialog.close());
    viewButton.addEventListener('click',()=>{if(viewButton.disabled)return;dialogImage.src=image.src;dialog.showModal()});
    dialog.addEventListener('close',()=>dialogImage.removeAttribute('src'));dialog.append(dialogImage,closeButton);document.body.append(dialog);
    preview.style.cssText='box-sizing:border-box;width:100%;min-width:0;height:210px;min-height:100px;display:flex;align-items:center;justify-content:center;overflow:hidden;border:1px dashed #36516f;border-radius:7px;color:#93a9c4';
    const sizeKey=id=>`clickbank-chart-height:${id}${number===2?':2':''}`;
    const widthKey=id=>`clickbank-chart-width:${id}${number===2?':2':''}`;
    const productSizeKey=(offer,dimension)=>offer?.productKey?`clickbank-chart-product-${dimension}:${encodeURIComponent(offer.productKey)}:${number}`:'';
    const handle=document.createElement('div');handle.textContent='◢';handle.title='Arraste para baixo e para a esquerda para ampliar';handle.setAttribute('aria-label',`Redimensionar imagem ${number}: arraste ou use as setas`);handle.setAttribute('role','separator');handle.setAttribute('tabindex','0');handle.style.cssText='position:absolute;left:0;bottom:0;width:22px;height:22px;display:flex;align-items:center;justify-content:center;cursor:nesw-resize;touch-action:none;color:#9eb5d0;user-select:none;transform:scaleX(-1)';
    let resizeStart=null;
    const setWidth=value=>{chartArea.style.width=`min(${Math.max(120,Math.min(10000,Math.round(value)))}px, 100%)`};
    const setHeight=value=>{preview.style.aspectRatio='auto';preview.style.height=`${Math.max(100,Math.min(10000,Math.round(value)))}px`};
    const saveSize=id=>{try{const width=String(Math.round(chartArea.getBoundingClientRect().width)),height=String(Math.round(preview.getBoundingClientRect().height)),offer=getOffer();localStorage.setItem(widthKey(id),width);localStorage.setItem(sizeKey(id),height);if(productSizeKey(offer,'width')){localStorage.setItem(productSizeKey(offer,'width'),width);localStorage.setItem(productSizeKey(offer,'height'),height)}const sibling=[...(chartArea.parentElement?.children||[])].find(element=>element!==chartArea),siblingWidth=Math.round(sibling?.getBoundingClientRect().width||0);if(siblingWidth>=120){localStorage.setItem(`clickbank-chart-width:${id}${number===1?':2':''}`,String(siblingWidth));if(offer?.productKey)localStorage.setItem(`clickbank-chart-product-width:${encodeURIComponent(offer.productKey)}:${number===1?2:1}`,String(siblingWidth))}}catch{}};
    handle.addEventListener('pointerdown',event=>{if(!loadedId)return;event.preventDefault();resizeStart={id:loadedId,x:event.clientX,y:event.clientY,width:chartArea.getBoundingClientRect().width,height:preview.getBoundingClientRect().height,pointerId:event.pointerId,widthStyle:chartArea.style.width,heightStyle:preview.style.height};handle.setPointerCapture(event.pointerId)});
    handle.addEventListener('pointermove',event=>{if(!resizeStart||resizeStart.pointerId!==event.pointerId||resizeStart.id!==loadedId)return;setWidth(resizeStart.width+resizeStart.x-event.clientX);setHeight(resizeStart.height+event.clientY-resizeStart.y)});
    handle.addEventListener('pointerup',event=>{if(!resizeStart||resizeStart.pointerId!==event.pointerId)return;const start=resizeStart;resizeStart=null;if(start.id===loadedId)saveSize(start.id)});
    handle.addEventListener('pointercancel',event=>{if(!resizeStart||resizeStart.pointerId!==event.pointerId)return;const start=resizeStart;resizeStart=null;if(start.id===loadedId){chartArea.style.width=start.widthStyle;preview.style.height=start.heightStyle}});
    handle.addEventListener('keydown',event=>{if(!loadedId||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key))return;event.preventDefault();const step=event.shiftKey?30:10;if(event.key==='ArrowLeft'||event.key==='ArrowRight')setWidth(chartArea.getBoundingClientRect().width+(event.key==='ArrowLeft'?step:-step));else setHeight(preview.getBoundingClientRect().height+(event.key==='ArrowDown'?step:-step));saveSize(loadedId)});
    image.style.cssText='display:none;width:100%;height:100%;object-fit:contain;object-position:center';image.alt=`Gráfico de tendência, imagem ${number}`;
    placeholder.textContent='Nenhuma imagem colada';status.setAttribute('role','status');status.style.cssText='min-height:1em;margin-top:5px;font-size:.75rem;color:#9eb5d0';
    const actionRow=document.createElement('div');actionRow.style.cssText='display:flex;align-items:center;gap:6px;flex-wrap:wrap';actionRow.append(button,viewButton);actions.append(actionRow);header.append(heading,actions,status);preview.append(image,placeholder);chartArea.append(previewCaptured,preview,handle);section.append(header,chartArea);wrapper.append(section);
    let url='';
    function show(blob){if(dialog.open)dialog.close();if(url)URL.revokeObjectURL(url);url='';viewButton.disabled=true;if(blob instanceof Blob){url=URL.createObjectURL(blob);image.src=url;image.style.display='block';placeholder.hidden=true;viewButton.disabled=false}else{image.removeAttribute('src');image.style.display='none';placeholder.hidden=false}}
    button.addEventListener('click',async()=>{
      const id=String(getOffer()?.offerId||'');if(!id)return;
      button.disabled=true;status.textContent='Lendo área de transferência…';
      try {
        if(!navigator.clipboard?.read)throw new Error('A leitura da área de transferência não está disponível neste navegador.');
        const items=await navigator.clipboard.read();let blob=null;
        for(const item of items){const type=['image/png','image/jpeg','image/webp'].find(t=>item.types.includes(t));if(type){blob=await item.getType(type);break}}
        if(!blob)throw new Error('Copie uma imagem antes de clicar em Colar imagem.');
        if(blob.size>3*1024*1024)throw new Error('A imagem deve ter no máximo 3 MB.');
        if(loadedId===id){show(blob);status.textContent='Salvando imagem…'}
        const saved=await persist(()=>saveChart(id,field,blob));onSaved(saved);
        if(loadedId===id){showCaptured(saved,'saved');status.textContent='Imagem salva.'}
      }catch(error){if(loadedId===id)show(getOffer()?.[field]);if(loadedId===id)status.textContent=error?.name==='NotAllowedError'?'Permita o acesso à área de transferência no navegador.':(error?.message||'Não foi possível salvar a imagem. Tente novamente.');}
      finally{button.disabled=false}
    });
    return {section,header,actions,viewButton,button,chartArea,captured,status,load(offer,trend){const id=String(offer?.offerId||''),source=sharedChartSource(offer,getOffers(),field),sourceId=String(source?.offerId||id);let height=0,width=0;try{height=Number(localStorage.getItem(productSizeKey(offer,'height'))||localStorage.getItem(sizeKey(id))||localStorage.getItem(sizeKey(sourceId)));width=Number(localStorage.getItem(productSizeKey(offer,'width'))||localStorage.getItem(widthKey(id))||localStorage.getItem(widthKey(sourceId)))}catch{}const saved=Number.isFinite(height)&&height>=100&&height<=10000;preview.style.aspectRatio='auto';preview.style.height=saved?`${height}px`:'210px';if(Number.isFinite(width)&&width>=120&&width<=10000)setWidth(width);else chartArea.style.width='calc(50% - 6px)';const fallback=chartMode({},trend);const mode=source?'saved':number===1&&fallback==='illustration'?'illustration':'empty';show(source?.[field]);showCaptured(source,mode);if(mode==='illustration'){image.src='../top-performance/grafico-dados-insuficientes.svg';image.alt='Imagem ilustrativa: dados insuficientes no Google Trends';image.style.display='block';placeholder.hidden=true;viewButton.disabled=false}status.textContent=source&&sourceId!==id?`Imagem compartilhada da oferta #${sourceId}.`:mode==='illustration'?'Imagem ilustrativa: dados insuficientes; não significa zero buscas.':''}};
  });
  const [first,second]=slots,previews=document.createElement('div');
  previews.style.cssText='display:flex;flex-wrap:nowrap;align-items:flex-start;gap:12px;min-width:0;overflow:hidden';
  first.actions.append(second.actions.firstElementChild);
  first.chartArea.before(previews);previews.append(first.chartArea,second.chartArea);
  const descriptions=document.createElement('div');descriptions.style.cssText='display:flex;gap:18px;flex-wrap:wrap';
  for(const [index,slot] of slots.entries()){const item=document.createElement('div'),label=document.createElement('strong');label.textContent=`Imagem ${index+1}`;label.style.cssText='display:block;font-size:.75rem;color:#a9c4df';item.append(label,slot.captured,slot.status);descriptions.append(item)}
  first.header.append(descriptions);second.section.remove();
  return {load(offer){loadedId=String(offer?.offerId||'');for(const slot of slots)slot.load(offer,getTrend(offer?.offerId))}};
}
