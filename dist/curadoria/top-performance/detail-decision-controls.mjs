export function createDetailDecisionControls({container,status,options,getOfferId,getDecision,readDecision,saveDecision,appendDecision,flushPending,onSaved,formatDate}){
  let busy=false;
  function render(){
    const id=getOfferId(),current=getDecision(id),selected=current?.currentStatus||'Não definido';
    container.replaceChildren();
    for(const option of options){
      const button=document.createElement('button');
      button.type='button';button.className='decision-option '+option.tone+(option.value===selected?' selected':'');
      button.textContent=option.value;button.disabled=busy;button.setAttribute('aria-pressed',String(option.value===selected));
      button.onclick=()=>void choose(id,option.value);
      container.append(button);
    }
  }
  async function choose(id,value){
    if(busy||!id)return;
    busy=true;render();status.textContent='Salvando decisão…';
    try{
      if(!await flushPending())throw new Error('Não foi possível salvar as alterações pendentes.');
      const observed=await readDecision(id),current=observed||{offerId:id,currentStatus:'Não definido',history:[]};
      if(current.currentStatus===value&&(current.currentStatuses||[value]).length===1){status.textContent='Decisão já selecionada.';onSaved(current);return}
      let notes=String(current.notes||'');
      if(value==='Solicitação enviada')notes=[notes,'Solicitação enviada em '+formatDate(new Date())].filter(Boolean).join('\n');
      const latest=await readDecision(id);
      if(JSON.stringify(latest||null)!==JSON.stringify(observed||null))throw new Error('A decisão mudou em outra sessão. Tente novamente.');
      const entry=appendDecision(current,value,notes);entry.offerId=id;
      await saveDecision(entry);onSaved(entry);status.textContent='Decisão salva.';
    }catch(error){status.textContent=error?.message||'Não foi possível salvar a decisão.'}
    finally{busy=false;render()}
  }
  return{render,choose};
}
