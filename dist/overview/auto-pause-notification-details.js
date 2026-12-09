(function(global){
  const allowedTags=new Set(['LI','SECTION','SPAN','STRONG','SMALL','DIV','B','P']);
  const allowedClasses=new Set(['pause-comparison-item','pause-comparison-grid','pause-comparison-card','pause-comparison-label','pause-comparison-metrics','pause-comparison-daily','pause-reference-impressions','pause-comparison-reason']);
  function safeContent(document,html){
    const template=document.createElement('template');template.innerHTML=String(html||'').slice(0,100000);
    const fragment=document.createDocumentFragment();
    function copy(node,parent){
      if(node.nodeType===3){parent.append(document.createTextNode(node.textContent||''));return}
      if(node.nodeType!==1||!allowedTags.has(node.tagName))return;
      const element=document.createElement(node.tagName.toLowerCase()),classes=[...node.classList].filter(value=>allowedClasses.has(value));
      if(classes.length)element.className=classes.join(' ');
      for(const child of node.childNodes)copy(child,element);parent.append(element);
    }
    for(const node of template.content.childNodes)copy(node,fragment);
    return fragment;
  }
  function resolveCampaign(item,campaigns=[],inventory=new Map()){
    const name=String(item?.campaignName||'').trim();if(!name)return null;
    const records=Array.isArray(campaigns)?campaigns:[],id=String(item?.campaignInternalId||'').trim();
    if(id){const found=records.filter(record=>String(record?.id||'')===id);return found.length===1?{campaignInternalId:id,campaignName:name}:null}
    const referenceId=String(item?.referenceCampaignId||'').trim();
    if(referenceId){const found=records.filter(record=>String(inventory.get(String(record?.id||''))?.campaignId||'')===referenceId);return found.length===1?{campaignInternalId:String(found[0].id),campaignName:name}:null}
    const identity=String(item?.id||'').match(/^automatic-pause:(\d{10}):(\d{10}):([1-9]\d{0,19}):/);
    if(identity){const found=records.filter(record=>{const action=inventory.get(String(record?.id||''));return String(action?.managerCustomerId||'')===identity[1]&&String(action?.customerId||'')===identity[2]&&String(action?.campaignId||'')===identity[3]});if(found.length===1)return{campaignInternalId:String(found[0].id),campaignName:name};if(found.length>1)return null}
    const found=records.filter(record=>[record?.nome_campanha_exato,record?.nome_mcc,inventory.get(String(record?.id||''))?.campaignName].some(value=>String(value||'').trim()===name));
    return found.length===1?{campaignInternalId:String(found[0].id),campaignName:name}:null;
  }
  function open(item,document=global.document,resolveHistory=null,resolveDiary=null,openDiary=null,resolveImpressions=null){
    const dialog=document.getElementById('autoPauseDetailsDialog'),title=document.getElementById('autoPauseDetailsTitle'),description=document.getElementById('autoPauseDetailsDescription'),list=document.getElementById('autoPauseDetailsList');
    if(!dialog||!title||!description||!list)return false;
    const diaryButton=document.getElementById('autoPauseDetailsOpenDiary'),diary=typeof resolveDiary==='function'?resolveDiary(item):null;
    if(diaryButton){diaryButton.disabled=!diary;diaryButton.title=diary?'':'Campanha não identificada de forma única na base local.';diaryButton.onclick=diary&&typeof openDiary==='function'?()=>{dialog.close();openDiary(diary)}:null}
    const details=item?.details;title.textContent=details?.product?`Pausa aplicada · ${details.product}`:'Pausa automática aplicada';
    description.textContent=details?.candidatesHtml?'Dados registrados no momento da confirmação da pausa.':'Os detalhes da confirmação não foram preservados nesta notificação antiga.';
    list.replaceChildren();
    if(details?.candidatesHtml){list.append(safeContent(document,details.candidatesHtml));
      if(typeof resolveHistory==='function')for(const card of list.querySelectorAll('.pause-comparison-card')){
        if(card.querySelector('.pause-comparison-label')?.textContent?.trim()!=='Campanha de referência')continue;
        const id=card.querySelector('small')?.textContent?.match(/^ID Google Ads (\d+)$/)?.[1],name=card.querySelector('strong')?.textContent?.trim();
        const history=card.querySelector('.pause-comparison-daily');if(!id||!name||!history||!history.textContent.includes('Última variação'))continue;
        history.textContent=resolveHistory({id,name,at:item.createdAtUtc})||'Últimos cliques: datas indisponíveis nas capturas anteriores à pausa.';
      }
    }
    else{const row=document.createElement('li');row.textContent=[item?.campaignName||'Campanha',item?.ruleLabel?`Regra: ${item.ruleLabel}`:''].filter(Boolean).join(' · ');list.append(row)}
    if(details?.candidatesHtml&&typeof resolveImpressions==='function')for(const card of list.querySelectorAll('.pause-comparison-card')){
      if(card.querySelector('.pause-comparison-label')?.textContent?.trim()!=='Campanha de referência'||card.querySelector('.pause-reference-impressions'))continue;
      const id=card.querySelector('small')?.textContent?.match(/^ID Google Ads (\d+)$/)?.[1],name=card.querySelector('strong')?.textContent?.trim();
      if(!id||!name)continue;const rows=resolveImpressions({id,name,at:item.createdAtUtc});if(!Array.isArray(rows)||!rows.length)continue;
      const block=document.createElement('small');block.className='pause-reference-impressions';block.textContent='Últimas impressões (capturas anteriores à pausa):\n'+rows.map(row=>row.date+': '+row.impressions).join('\n');card.append(block);
    }
    const referenceButton=document.getElementById('autoPauseDetailsOpenReferenceDiary');
    if(referenceButton){
      const card=[...list.querySelectorAll('.pause-comparison-card')].find(node=>node.querySelector('.pause-comparison-label')?.textContent?.trim()==='Campanha de referência');
      const referenceId=card?.querySelector('small')?.textContent?.match(/^ID Google Ads (\d+)$/)?.[1],name=card?.querySelector('strong')?.textContent?.trim();
      const reference=referenceId&&name&&typeof resolveDiary==='function'?resolveDiary({campaignName:name,referenceCampaignId:referenceId}):null;
      referenceButton.disabled=!reference;referenceButton.title=reference?'':'Campanha de referência não identificada de forma única na base local.';
      referenceButton.onclick=reference&&typeof openDiary==='function'?()=>{dialog.close();openDiary(reference)}:null;
    }
    if(!dialog.open)dialog.showModal();return true;
  }
  global.HubAutoPauseNotificationDetails=Object.freeze({open,safeContent,resolveCampaign});
})(globalThis);
