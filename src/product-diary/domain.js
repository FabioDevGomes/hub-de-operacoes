(function(global){
  // Virtual sale rows are display-only: never added to the source diary.
    function excelDate(serial){const utc=Math.round((Number(serial)-25569)*86400000);return new Date(utc)}
    function sheetDailyRows(sheet){if(!sheet)return[];return sheet.rows.filter(r=>{const v=r.cells.A?.value;return typeof v==='number'&&v>=30000&&v<=70000})}
    function productDiaryRowDate(row){const rowDate=String(row?.date||row?.data||'').trim();if(/^\d{4}-\d{2}-\d{2}$/.test(rowDate))return rowDate;const raw=row?.cells?.A?.value;if(typeof raw==='number'&&Number.isFinite(raw))return excelDate(raw).toISOString().slice(0,10);const text=String(row?.cells?.A?.text??raw??'').trim(),iso=text.match(/^(\d{4}-\d{2}-\d{2})/);if(iso)return iso[1];const local=text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);return local?`${local[3]}-${local[2].padStart(2,'0')}-${local[1].padStart(2,'0')}`:''}
    function productDiaryHasSales(row,provisionalSaleDates){const conversions=Number(row?.cells?.F?.value);return Number.isFinite(conversions)&&conversions>0||provisionalSaleDates.has(productDiaryRowDate(row))}
    function productDiaryManualSaleCount(row,manualSalesByDate){return Math.max(0,Math.floor(Number(manualSalesByDate.get(productDiaryRowDate(row))?.pendingConversions)||0))}
    function productDiaryRowsWithManualSales(rows,manualSalesByDate){const result=[...(rows||[])],seen=new Set(result.map(productDiaryRowDate).filter(Boolean));for(const[date,sale]of manualSalesByDate){const count=Math.max(0,Math.floor(Number(sale?.pendingConversions)||0));if(!count||seen.has(date))continue;const[year,month,day]=date.split('-');result.push({date,cells:{A:{value:date,text:`${day}/${month}/${year}`},Q:{value:`Venda manual provisória (${count}); aguardando confirmação MCC D−1`}}});seen.add(date)}return result.sort((a,b)=>productDiaryRowDate(a).localeCompare(productDiaryRowDate(b)))}
    function productDiaryRowsThroughDate(rows,cutoff,resumeDate=null){if(!/^\d{4}-\d{2}-\d{2}$/.test(String(cutoff||'')))return[...(rows||[])];const resumed=/^\d{4}-\d{2}-\d{2}$/.test(String(resumeDate||''))&&resumeDate>=cutoff;return(rows||[]).filter(row=>{const date=productDiaryRowDate(row);return!date||date<=cutoff||resumed&&date>=resumeDate})}
    function productDiaryTotals(rows,cutoff,manualSalesByDate=new Map(),resumeDate=null){
      const totals={investment:null,clicks:null,conversions:null};
      const bounded=productDiaryRowsThroughDate(productDiaryRowsWithManualSales(rows,manualSalesByDate),cutoff,resumeDate);
      for(const row of bounded){
        for(const [key,column]of [['investment','O'],['clicks','C'],['conversions','F']]){
          const raw=row?.cells?.[column]?.value;
          if((typeof raw!=='number'&&typeof raw!=='string')||String(raw).trim()==='')continue;
          const value=Number(raw);if(!Number.isFinite(value))continue;
          totals[key]=(totals[key]??0)+value;
        }
        const pending=productDiaryManualSaleCount(row,manualSalesByDate);
        if(pending)totals.conversions=(totals.conversions??0)+pending;
      }
      if(totals.investment!==null)totals.investment=Math.round((totals.investment+Number.EPSILON)*100)/100;
      return totals;
    }
    // CPC in BRL uses observed investment and clicks; USD uses click-weighted daily CPC.
    function productDiaryTableTotals(rows){
      const totals={B:null,C:null,F:null,I:null,J:null,O:null,P:null};
      let usdCost=0,usdClicks=0,usdComplete=true,brlComplete=true;
      const number=value=>{if((typeof value!=='number'&&typeof value!=='string')||String(value).trim()==='')return null;const n=Number(value);return Number.isFinite(n)?n:null};
      for(const row of rows||[]){
        const clicks=number(row?.cells?.C?.value),spend=number(row?.cells?.O?.value),cpc=number(row?.cells?.I?.value);
        if(clicks===null){if(spend!==null&&spend!==0)brlComplete=false;if(cpc!==null)usdComplete=false}
        else if(clicks<0){brlComplete=false;usdComplete=false}
        else if(clicks>0){if(spend===null)brlComplete=false;if(cpc===null||cpc<0)usdComplete=false;else{usdCost+=cpc*clicks;usdClicks+=clicks}}
        for(const column of ['B','C','F','O','P']){
          const raw=row?.cells?.[column]?.value;
          if((typeof raw!=='number'&&typeof raw!=='string')||String(raw).trim()==='')continue;
          const value=Number(raw);if(!Number.isFinite(value))continue;
          totals[column]=(totals[column]??0)+value;
        }
      }
      for(const column of Object.keys(totals)){
        if(totals[column]===null)continue;
        const scale=['O','P'].includes(column)?100:1e12;
        totals[column]=Math.round((totals[column]+Number.EPSILON)*scale)/scale;
      }
      if(brlComplete&&totals.C>0&&totals.O!==null)totals.J=totals.O/totals.C;
      if(usdComplete&&totals.C>0&&usdClicks===totals.C)totals.I=usdCost/usdClicks;
      return totals;
    }
    function isoDateInTimeZone(timestamp,timeZone){
      const date=new Date(timestamp);if(!Number.isFinite(date.getTime())||!timeZone)return'';
      try{const parts=new Intl.DateTimeFormat('en-US',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date),values=Object.fromEntries(parts.filter(part=>part.type!=='literal').map(part=>[part.type,part.value]));return values.year&&values.month&&values.day?`${values.year}-${values.month}-${values.day}`:''}catch{return''}
    }
    function validNonNegativeCount(value){if(value==null||String(value).trim()==='')return null;const number=Number(value);return Number.isSafeInteger(number)&&number>=0?number:null}
    function productDiaryD0CaptureSeries(snapshots,{campaignInternalId,managerCustomerId='',customerId='',campaignId='',now=new Date()}={}){
      const internalId=String(campaignInternalId||'').trim();if(!internalId)return{points:[],dates:[],today:isoDateInTimeZone(now,'America/Sao_Paulo'),timeZone:'America/Sao_Paulo',timeZoneKnown:false};
      const normalizeCustomer=value=>String(value||'').replace(/\D/g,''),managerFilter=normalizeCustomer(managerCustomerId),customerFilter=normalizeCustomer(customerId),campaignFilter=String(campaignId||'').trim(),seen=new Set(),points=[],timeZoneObservations=[];
      for(const snapshot of Array.isArray(snapshots)?snapshots:[]){
        const completedAtUtc=String(snapshot?.completedAtUtc||''),completedAt=Date.parse(completedAtUtc),accounts=Array.isArray(snapshot?.accounts)?snapshot.accounts:[];
        if(snapshot?.periodType!=='D0'||!Number.isFinite(completedAt)||!accounts.length||Number(snapshot.accountCount)!==accounts.length||accounts.some(account=>account?.queryComplete!==true))continue;
        const matches=[];
        for(const account of accounts){
          if(managerFilter&&normalizeCustomer(account?.managerCustomerId)!==managerFilter||customerFilter&&normalizeCustomer(account?.customerId)!==customerFilter)continue;
          const timeZone=String(account?.timeZone||''),date=String(account?.date||'');
          if(!timeZone||!/^\d{4}-\d{2}-\d{2}$/.test(date)||isoDateInTimeZone(completedAtUtc,timeZone)!==date)continue;
          const mappedCampaigns=(Array.isArray(account?.campaigns)?account.campaigns:[]).filter(item=>String(item?.campaignInternalId||'')===internalId&&item?.mappingStatus==='mapped'&&(!campaignFilter||String(item?.campaignId||'')===campaignFilter));
          if(mappedCampaigns.length!==1)continue;
          timeZoneObservations.push({timeZone,completedAt});
          const campaigns=mappedCampaigns.filter(item=>item.metricsAvailable===true&&item.inferredZero!==true);
          if(campaigns.length!==1)continue;
          const campaign=campaigns[0],impressions=validNonNegativeCount(campaign.impressions),clicks=validNonNegativeCount(campaign.clicks);
          if(impressions==null||clicks==null)continue;
          matches.push({snapshotId:String(snapshot.id||snapshot.runId||''),completedAtUtc,date,timeZone,impressions,clicks});
        }
        const snapshotKey=String(snapshot.id||snapshot.runId||completedAtUtc);
        if(matches.length!==1||seen.has(snapshotKey))continue;
        seen.add(snapshotKey);points.push(matches[0]);
      }
      points.sort((a,b)=>Date.parse(a.completedAtUtc)-Date.parse(b.completedAtUtc));
      timeZoneObservations.sort((a,b)=>a.completedAt-b.completedAt);
      const selectedTimeZone=timeZoneObservations.at(-1)?.timeZone||'America/Sao_Paulo',today=isoDateInTimeZone(now,selectedTimeZone)||isoDateInTimeZone(now,'America/Sao_Paulo');
      return{points,dates:[...new Set(points.map(point=>point.date))].sort((a,b)=>b.localeCompare(a)),today,timeZone:selectedTimeZone,timeZoneKnown:timeZoneObservations.length>0};
    }
    function geographicConversionKey(info,row){const manager=String(info?.managerCustomerId||''),customer=String(info?.customerId||''),campaign=String(info?.campaignId||'');if(!/^\d{10}$/.test(manager)||!/^\d{10}$/.test(customer)||!/^[1-9]\d{0,19}$/.test(campaign)||!/^\d{4}-\d{2}-\d{2}$/.test(row?.date||''))return'';return 'hub:geographic-conversion:v1:'+JSON.stringify([manager,customer,campaign,row.date,...['country','region','city'].map(key=>String(row[key+'Id']||row[key]||'').trim())])}
    function geographicAttentionKey(info,row){const key=geographicConversionKey(info,row);return key?key.replace('hub:geographic-conversion:v1:','hub:geographic-attention:v1:'):''}
    function geographicExclusionKey(info,type,locationId){const manager=String(info?.managerCustomerId||''),customer=String(info?.customerId||''),campaign=String(info?.campaignId||''),id=String(locationId||'').replace(/^geoTargetConstants\//,'');if(!/^\d{10}$/.test(manager)||!/^\d{10}$/.test(customer)||!/^[1-9]\d{0,19}$/.test(campaign)||!/^[1-9]\d{0,19}$/.test(id)||!['city','region','country'].includes(type))return'';return 'hub:geographic-exclusion:v1:'+JSON.stringify([manager,customer,campaign,type,id])}
    function geographicAutomaticAttention(rows){
      const eligible=(Array.isArray(rows)?rows:[]).filter(row=>/^(?:geoTargetConstants\/)?[1-9]\d*$/.test(String(row?.cityId||''))&&typeof row.city==='string'&&!/^não (identificad[ao]|informado)$/i.test(row.city)&&Number.isSafeInteger(row.clicks)&&row.clicks>0&&Number.isFinite(row.cost)&&row.cost>0);
      if(!eligible.length)return new Set();
      const maxCost=Math.max(...eligible.map(row=>row.cost)),maxCpc=Math.max(...eligible.map(row=>row.cost/row.clicks));
      return new Set(eligible.filter(row=>row.cost===maxCost||row.cost/row.clicks===maxCpc));
    }
    const geographicSortPreferenceKey='hub:product-diary:geographic-sort:v1',geographicSortKeys=new Set(['date','country','region','city','clicks','cost','cpc']);
    function readGeographicSort(preferences){try{const value=JSON.parse(preferences.getItem(geographicSortPreferenceKey)||'null');if(value&&geographicSortKeys.has(value.key)&&['asc','desc'].includes(value.direction))return value}catch{}return {key:'cost',direction:'desc'}}
    function saveGeographicSort(preferences,key,direction){if(!geographicSortKeys.has(key)||!['asc','desc'].includes(direction))return false;try{preferences.setItem(geographicSortPreferenceKey,JSON.stringify({key,direction}));return true}catch{return false}}
    function geographicReportForDate(report,date){return {...report,baseline:report.baseline.filter(row=>row?.segments?.date===date),...(Array.isArray(report.regions)?{regions:report.regions.filter(row=>row?.segments?.date===date)}:{}),details:report.details.filter(row=>row?.segments?.date===date)}}
    function guruMediaConversionsUrl(now=new Date()){
      const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now),value=type=>parts.find(part=>part.type===type)?.value,day=`${value('year')}-${value('month')}-${value('day')}`;
      return 'https://stats.gurumedia.com/reporting/conversions?'+new URLSearchParams({report:`$timezone_id:80&from=${day}&to=${day}&show_events:true&show_conversions:true&query$filters@;&search_terms@`}).toString();
    }
    function sortGeographicRows(rows,key='cost',direction='desc'){
      const fields=new Set(['date','country','region','city','clicks','cost','cpc']),field=fields.has(key)?key:'cost',sign=direction==='asc'?1:-1;
      const value=row=>field==='cpc'?(row.clicks>0?row.cost/row.clicks:null):row[field];
      return (Array.isArray(rows)?rows:[]).map((row,index)=>({row,index})).sort((a,b)=>{const left=value(a.row),right=value(b.row),missing=v=>v==null||v===''||(typeof v==='number'&&!Number.isFinite(v));if(missing(left)||missing(right))return missing(left)===missing(right)?a.index-b.index:missing(left)?1:-1;const order=typeof left==='number'&&typeof right==='number'?left-right:String(left).localeCompare(String(right),'pt-BR',{numeric:true,sensitivity:'base'});return order?sign*order:a.index-b.index}).map(item=>item.row);
    }
    function reconcileGeographicReport(report){
      const makeKey=(row,region)=>JSON.stringify([String(row?.segments?.date||''),String(row?.userLocationView?.countryCriterionId||''),...(region?[String(row?.segments?.geoTargetRegion||'')]:[])]),sum=(map,key,row)=>{const clicks=Number(row?.metrics?.clicks),cost=Number(row?.metrics?.costMicros);if(!Number.isSafeInteger(clicks)||clicks<0||!Number.isSafeInteger(cost)||cost<0)throw Error('Métricas geográficas inválidas.');const v=map.get(key)||{clicks:0,cost:0};v.clicks+=clicks;v.cost+=cost;map.set(key,v)},aggregate=(rows,region)=>{const map=new Map();for(const row of rows)sum(map,makeKey(row,region),row);return map},output=[...report.details];
      if(!Array.isArray(report.regions))return{rows:output,complete:false};
      let complete=true;const subtract=(parent,children,region)=>{const p=aggregate(parent,region),c=aggregate(children,region);for(const [key,total] of p){const child=c.get(key)||{clicks:0,cost:0},clicks=total.clicks-child.clicks,cost=total.cost-child.cost;if(clicks<0||cost<0||(clicks===0&&cost!==0)){complete=false;continue}if(clicks>0){const [date,country,state]=JSON.parse(key);output.push({segments:{date,...(region&&state?{geoTargetRegion:state}:{})},userLocationView:{countryCriterionId:country},metrics:{clicks:String(clicks),costMicros:String(cost)},geographicResidual:true})}}for(const key of c.keys())if(!p.has(key))complete=false};
      subtract(report.regions,report.details,true);subtract(report.baseline,report.regions,false);return{rows:output,complete};
    }
    function productDiaryDailyChartRows(snapshot){
      const source=Array.isArray(snapshot?.displayRows)?snapshot.displayRows:(snapshot?.rows||[]),sales=snapshot?.manualSalesByDate instanceof Map?snapshot.manualSalesByDate:new Map(),rows=productDiaryRowsThroughDate(productDiaryRowsWithManualSales(source,sales),snapshot?.pauseConfirmedAt,snapshot?.pauseReactivatedAt),read=(row,col)=>{const raw=row?.cells?.[col]?.value;if(raw==null||String(raw).trim()==='')return null;const value=Number(raw);return Number.isFinite(value)&&value>=0?value:null};
      return rows.map(row=>{const conversions=read(row,'F'),pending=productDiaryManualSaleCount(row,sales);return{date:productDiaryRowDate(row),clicks:read(row,'C'),impressions:read(row,'B'),conversions:pending?(conversions??0)+pending:conversions}}).filter(row=>row.date).sort((a,b)=>a.date.localeCompare(b.date));
    }
    const productColumns=[['A','Data'],['B','Impr.'],['C','Cliques Google'],['D','Cliques plataforma'],['E','Avanço presell'],['F','Conv.'],['G','CTR'],['H','Checkout'],['I','Custo médio US$'],['J','Custo médio R$'],['K','% 1ª posição'],['L','% parte sup.'],['R','Parc. impr. pesquisa'],['M','Orçam. diário'],['N','Estratégia'],['O','Investimento'],['P','Comissão'],['Q','Observações']];
  global.ProductDiaryDomain=Object.freeze({excelDate,sheetDailyRows,productDiaryRowDate,productDiaryHasSales,productDiaryManualSaleCount,productDiaryRowsWithManualSales,productDiaryRowsThroughDate,productDiaryTotals,productDiaryTableTotals,productDiaryD0CaptureSeries,geographicConversionKey,geographicAttentionKey,geographicExclusionKey,geographicAutomaticAttention,readGeographicSort,saveGeographicSort,geographicReportForDate,guruMediaConversionsUrl,reconcileGeographicReport,sortGeographicRows,productDiaryDailyChartRows,productColumns});
})(typeof window==='object'?window:globalThis);
