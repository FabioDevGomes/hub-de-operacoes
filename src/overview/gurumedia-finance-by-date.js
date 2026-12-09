(function(root){
  function saleKey(sale){const value=String(sale?.saleKey||'').trim().toLowerCase();return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value)?value:''}
  function billingSaleKey(sale){if(sale?.source!=='gurumedia_postback')return'';for(const raw of [sale.external_id,sale.source_ref,sale.sale_id]){const value=String(raw||'').trim().toLowerCase(),match=value.match(/^(?:external:)?gurumedia_postback:([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/);if(match)return match[1]}return''}
  function isOverridden(sale){return sale?.manual_value_override===true||(Array.isArray(sale?.source_overrides)&&sale.source_overrides.some(field=>['sale_date','value_brl','value_usd'].includes(field)))}
  function buildIndex(projection,billingRows){
    const salesByCampaign=new Map(),saleByKey=new Map(),overriddenKeys=new Set(),deduplicatedKeys=new Set(),mccRepresentedSaleIdsByCampaign=new Map();
    for(const[campaignId,group]of projection?.byCampaignId||[]){const id=String(campaignId),sales=Array.isArray(group?.sales)?group.sales:[];salesByCampaign.set(id,sales);for(const sale of sales){const key=saleKey(sale);if(key&&!saleByKey.has(key))saleByKey.set(key,sale)}}
    for(const sale of billingRows||[]){if(!sale||sale.active===false||sale.source!=='gurumedia_postback')continue;const campaignId=String(sale.campaign_id||'').trim(),key=billingSaleKey(sale);if(sale.mcc_match_aggregate_id&&campaignId){const ids=mccRepresentedSaleIdsByCampaign.get(campaignId)||new Set();ids.add(String(sale.sale_id||'').trim().toLowerCase());mccRepresentedSaleIdsByCampaign.set(campaignId,ids)}if(!campaignId||!key||!saleByKey.has(key))continue;if(isOverridden(sale))overriddenKeys.add(key);else deduplicatedKeys.add(key)}
    return{salesByCampaign,saleByKey,overriddenKeys,deduplicatedKeys,mccRepresentedSaleIdsByCampaign};
  }
  function financeByDate({campaignId,index,billingRows,saleKey,billingSaleKey,isOverridden,payoutInBrl,aggregateBilling,exchangeRate}){
    const id=String(campaignId||''),byDate=new Map(),allKeys=index.saleByKey,overriddenKeys=index.overriddenKeys,mccRepresentedSaleIds=index.mccRepresentedSaleIdsByCampaign.get(id)||new Set();
    const add=(date,amount,count=1)=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(String(date||'')))return;const current=byDate.get(date)||{count:0,payoutCount:0,commissionBrl:null,complete:true};current.count+=Math.max(0,Number(count)||0);if(amount!=null){current.payoutCount+=Math.max(1,Number(count)||0);current.commissionBrl=(current.commissionBrl||0)+Number(amount)}else current.complete=false;byDate.set(date,current)};
    for(const sale of index.salesByCampaign.get(id)||[]){const key=saleKey(sale);if(key&&overriddenKeys.has(key))continue;const representedByMcc=key&&mccRepresentedSaleIds.has(key);add(String(sale?.campaignDate||''),payoutInBrl?.(sale,Number(exchangeRate))??null,representedByMcc?0:1)}
    for(const sale of billingRows||[]){if(sale?.source!=='gurumedia_postback')continue;const key=billingSaleKey(sale);if(key&&allKeys.has(key)&&!isOverridden(sale))continue;const summary=aggregateBilling?.([sale],exchangeRate)?.get(id)?.all||null,count=sale.mcc_match_aggregate_id?0:Math.max(0,Number(sale.conversion_count)||1);add(String(sale.sale_date||''),summary?.complete?summary.amount:null,count)}
    for(const current of byDate.values())if(current.commissionBrl!=null)current.commissionBrl=Math.round((current.commissionBrl+Number.EPSILON)*100)/100;
    return byDate;
  }
  function salesRows({campaignIds,projection,billingSales,payoutInBrl,aggregateBilling,exchangeRate}){
    const index=buildIndex(projection,billingSales),billingByCampaign=new Map();
    for(const sale of billingSales||[]){if(!sale||sale.active===false)continue;const id=String(sale.campaign_id||'').trim();if(!id)continue;const rows=billingByCampaign.get(id)||[];rows.push(sale);billingByCampaign.set(id,rows)}
    return [...new Set(campaignIds.map(String).filter(Boolean))].map(campaignId=>{
      const byDate=financeByDate({campaignId,index,billingRows:billingByCampaign.get(campaignId)||[],saleKey,billingSaleKey,isOverridden,payoutInBrl,aggregateBilling,exchangeRate});
      return {campaignId,guruMediaSalesCount:[...byDate.values()].reduce((total,row)=>total+row.count,0)};
    });
  }
  root.GuruMediaFinanceByDate=Object.freeze({financeByDate,buildIndex,salesRows,saleKey,billingSaleKey,isOverridden});
})(globalThis);
