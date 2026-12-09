(function(root){
  const iso=/^\d{4}-\d{2}-\d{2}$/;
  const nextDay=day=>{const value=new Date(day+'T00:00:00Z');if(!Number.isFinite(value.getTime())||value.toISOString().slice(0,10)!==day)return null;value.setUTCDate(value.getUTCDate()+1);return value.toISOString().slice(0,10)};
  function campaign(input){
    const sale=String(input?.firstSaleDate||'');if(!input?.saleSourcesReady)return{value:null,reason:'Fontes de venda ainda indisponíveis.'};
    if(!iso.test(sale)||!nextDay(sale))return{value:null,reason:'Primeira venda não identificada.'};
    const allDays=Array.isArray(input.days)?input.days:[],invalidDates=allDays.some(row=>!iso.test(String(row.date||''))||!nextDay(String(row.date||''))),rows=allDays.filter(row=>iso.test(String(row.date||''))&&nextDay(String(row.date||''))&&String(row.date)>sale).sort((a,b)=>a.date.localeCompare(b.date));
    if(!rows.length)return{value:null,reason:'Não há dias posteriores disponíveis no histórico.'};
    const start=nextDay(sale),end=rows.at(-1).date,byDate=new Map();let duplicates=false;
    for(const row of rows){if(byDate.has(row.date)){duplicates=true;continue}const raw=row.cost,value=raw==null||raw===''?null:Number(raw);byDate.set(row.date,Number.isFinite(value)&&value>=0?value:null)}
    let expected=start,missing=0,observed=0,total=0;const observedDates=[];while(expected&&expected<=end){const value=byDate.get(expected);if(value==null)missing++;else{observed++;observedDates.push(expected);total+=value}expected=nextDay(expected)}
    if(!observed)return{value:null,reason:`Gasto indisponível no período ${start} a ${end}.`,start,end};
    const consolidated=input?.totals?.investment,knownTotal=consolidated!=null&&consolidated!==''&&Number.isFinite(Number(consolidated))?Number(consolidated):null,allCosts=allDays.reduce((sum,row)=>{const raw=row?.cost,value=raw==null||raw===''?null:Number(raw);return Number.isFinite(value)&&value>=0?sum+value:sum},0),coverageUnverified=knownTotal==null||Math.abs(allCosts-knownTotal)>0.05;
    return{value:total,partial:missing>0||duplicates||invalidDates||coverageUnverified,reason:`${observed} dia(s) com gasto, ${missing} sem registro${duplicates?'; datas duplicadas':''}${invalidDates?'; há datas inválidas':''}${coverageUnverified?'; histórico não reconcilia integralmente com o gasto consolidado':''}.`,start,end,observed,missing,observedDates};
  }
  function product(inputs){const dates=inputs.filter(item=>item?.saleSourcesReady).map(item=>String(item.firstSaleDate||'')).filter(date=>iso.test(date)&&nextDay(date)).sort(),firstSaleDate=dates[0]||null;if(!firstSaleDate)return{value:null,status:'indisponível',covered:0,total:inputs.length,details:inputs.map(()=>({value:null,reason:'Data da primeira venda não identificada.'})),firstSaleDate:null};const details=inputs.map(item=>campaign({...item,firstSaleDate,saleSourcesReady:true})),known=details.filter(item=>item.value!=null),value=known.length?known.reduce((sum,item)=>sum+item.value,0):null,unknownSales=inputs.some(item=>!item?.saleSourcesReady);return{value,status:!known.length?'indisponível':unknownSales||known.length<details.length||known.some(item=>item.partial)?'parcial':'completo',covered:known.length,total:inputs.length,details,firstSaleDate}}
  root.TestedProductPostSaleSpend=Object.freeze({campaign,product});
})(typeof window==='object'?window:globalThis);
