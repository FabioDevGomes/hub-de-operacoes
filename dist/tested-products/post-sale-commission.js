(function(root){
  const number=value=>value==null||value===''?null:Number.isFinite(Number(value))?Number(value):null;
  function reconcile(day){
    const mcc=number(day?.mcc),adjustment=number(day?.adjustment),billing=number(day?.billing),guru=number(day?.guru);
    const candidates=[];if(mcc!=null)candidates.push({name:'MCC/Diário',value:mcc+(adjustment??0)});else if(adjustment!=null&&adjustment!==0)candidates.push({name:'ajuste provisório',value:adjustment});
    if(billing!=null)candidates.push({name:'Faturamento',value:billing});if(guru!=null)candidates.push({name:'GuruMedia',value:guru});
    if(!candidates.length)return{value:null,partial:true,reason:'Comissão não observada.'};
    const positive=candidates.filter(item=>item.value!==0),ambiguous=positive.length>1,partial=Boolean(day?.incomplete)||ambiguous||(mcc==null&&adjustment!=null&&adjustment!==0);
    return{value:positive.length===1?positive[0].value:Math.max(...candidates.map(item=>item.value)),partial,reason:ambiguous?'Fontes sobrepostas sem conciliação individual: exibido maior valor observado.':partial?'Comissão ou conversão de moeda incompleta.':'Comissão registrada em '+candidates.map(item=>item.name).join(', ')+'.'};
  }
  function campaign(input){
    const spend=root.TestedProductPostSaleSpend?.campaign(input);if(!spend||spend.value==null)return{value:null,reason:spend?.reason||'Cobertura de gasto indisponível.',start:spend?.start,end:spend?.end};
    const entries=typeof input.commissionByDate?.get==='function'?input.commissionByDate:new Map(),next=day=>{const date=new Date(day+'T00:00:00Z');date.setUTCDate(date.getUTCDate()+1);return date.toISOString().slice(0,10)};
    let date=spend.start,total=0,observed=0,missing=0,partial=Boolean(spend.partial||input.commissionSourcesPartial),ambiguities=0;const spendDates=new Set(spend.observedDates||[]);
    while(date<=spend.end){if(spendDates.has(date)){const result=reconcile(entries.get(date));if(result.value==null)missing++;else{total+=result.value;observed++;if(result.partial){partial=true;ambiguities++}}}date=next(date)}
    if(!observed)return{value:null,reason:`Comissões indisponíveis no período ${spend.start} a ${spend.end}.`,start:spend.start,end:spend.end};
    return{value:total,partial:partial||missing>0,start:spend.start,end:spend.end,reason:`${observed} dia(s) com comissão observada, ${missing} sem comissão identificada${ambiguities?`; ${ambiguities} dia(s) com conciliação ou valor incompleto`:''}${spend.partial?'; cobertura do gasto parcial':''}${input.commissionSourcesPartial?'; fonte de vendas parcial':''}.`};
  }
  function product(inputs){const details=inputs.map(campaign),known=details.filter(item=>item.value!=null);return{value:known.length?known.reduce((sum,item)=>sum+item.value,0):null,status:!known.length?'indisponível':known.length<details.length||known.some(item=>item.partial)?'parcial':'completo',covered:known.length,total:details.length,details}}
  root.TestedProductPostSaleCommission=Object.freeze({reconcile,campaign,product});
})(typeof window==='object'?window:globalThis);
