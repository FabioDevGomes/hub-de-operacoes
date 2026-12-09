(function(root){
  const number=value=>value==null||value===''?null:Number.isFinite(Number(value))?Number(value):null;
  function campaign(input,limit){
    const totals=input?.totals||{},clicks=number(totals.clicks),investment=number(totals.investment),revenue=number(totals.commission),days=(input?.days||[]).slice().sort((a,b)=>String(a.date).localeCompare(String(b.date)));
    if(!input?.saleSourcesReady)return{value:null,reason:'Conciliação de vendas ainda indisponível.'};
    if(clicks==null||investment==null||revenue==null||!days.length)return{value:null,reason:'Cliques, investimento, receita ou histórico diário ausentes.'};
    if(days.some(day=>!/^\d{4}-\d{2}-\d{2}$/.test(day.date)||number(day.clicks)==null||number(day.cost)==null||number(day.clicks)<0||number(day.cost)<0)||new Set(days.map(day=>day.date)).size!==days.length)return{value:null,reason:'Há dias duplicados, inválidos ou sem cliques ou gasto identificados.'};
    const sumClicks=days.reduce((sum,day)=>sum+number(day.clicks),0),sumCost=days.reduce((sum,day)=>sum+number(day.cost),0);
    if(sumClicks!==clicks||Math.abs(sumCost-investment)>0.05)return{value:null,reason:'Histórico diário não cobre os totais consolidados; pode haver valores históricos ou fontes adicionais.'};
    if(revenue>0&&!input.firstSaleDate)return{value:null,reason:'Há receita sem data confiável da primeira venda.'};
    if(input.firstSaleDate&&input.firstSaleDate>days.at(-1).date)return{value:null,reason:'A venda observada está fora da cobertura do histórico diário.'};
    let accumulated=0,spent=0;
    for(const day of days){const dailyClicks=number(day.clicks),cost=number(day.cost),next=accumulated+dailyClicks;
      if(input.firstSaleDate&&input.firstSaleDate<day.date)return{value:revenue-investment,estimated:false,reason:'Venda observada antes do limite; resultado observado mantido.'};
      if(next>=limit){
        if(input.firstSaleDate===day.date)return{value:null,reason:'Venda e limite no mesmo dia; a ordem não é conhecida.'};
        const fraction=dailyClicks>0?(limit-accumulated)/dailyClicks:0;spent+=cost*fraction;
        return{value:-spent,estimated:true,reason:'Pausa simulada no limite; gasto do dia proporcional aos cliques. Vendas posteriores desconsideradas.'};
      }
      spent+=cost;accumulated=next;
      if(input.firstSaleDate===day.date)return{value:revenue-investment,estimated:false,reason:'Venda observada antes do limite; resultado observado mantido.'};
    }
    return{value:revenue-investment,estimated:!input.firstSaleDate,reason:input.firstSaleDate?'Venda observada antes do limite; resultado observado mantido.':'Limite não atingido; ausência de venda limitada às fontes disponíveis.'};
  }
  function product(inputs,limit){const rows=inputs.map(item=>campaign(item,limit)),known=rows.filter(item=>item.value!=null),value=known.length?known.reduce((sum,item)=>sum+item.value,0):null;return{value,status:!known.length?'indisponível':known.length<rows.length?'parcial':'estimado',details:rows,covered:known.length,total:rows.length}}
  root.TestedProductSimulation=Object.freeze({campaign,product});
})(typeof window==='object'?window:globalThis);
