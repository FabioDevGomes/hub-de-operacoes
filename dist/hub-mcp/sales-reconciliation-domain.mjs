import { getCampaignDailyHistory } from './campaign-analysis-domain.mjs?v=2';

const validAmount = value => typeof value === 'number' && Number.isFinite(value) ? value : null;

function trackingCoverage(report,start,end) {
  const from=String(report?.startDate||''),to=String(report?.endDate||''),iso=/^\d{4}-\d{2}-\d{2}$/;
  if(!iso.test(from)||!iso.test(to)||from>to)return{status:'unknown',warning:'Não foi possível determinar o período coberto pelo cache do Tracking.'};
  const prefix=`O cache do Tracking cobre recebimentos de ${from} a ${to} (UTC).`;
  if(!start||!end)return{status:'unknown',warning:`${prefix} Sem início e fim solicitados não é possível verificar a cobertura completa.`};
  if(start<from||end>to)return{status:'partial',warning:`${prefix} Parte do período solicitado está fora dessa cobertura; ausência de venda não comprova que ela não ocorreu.`};
  return{status:'within_receipt_range',warning:`${prefix} O recorte é por recebimento; postbacks recebidos fora desse período podem corresponder a vendas ocorridas dentro dele.`};
}

export function getSalesReconciliation({base,billing,tracking,actions}, args={}) {
  const diary=getCampaignDailyHistory(base,{campaigns:[args.campaign],start_date:args.start_date,end_date:args.end_date,max_daily_rows:366});
  if(diary.not_found.length||diary.ambiguous.length) return {campaigns:diary.campaigns,not_found:diary.not_found,ambiguous:diary.ambiguous};
  const info=diary.campaigns[0],candidates=(base.campanhas||[]).filter(c=>String(c.nome_mcc||'').trim()===info.campaign_name&&String(c.conta_id||'').replace(/\D/g,'').slice(-4)===String(info.account_suffix||'')&&String((base.mccs||[]).find(m=>String(m.id)===String(c.mcc_id))?.nome||c.mcc_nome||'MCC não identificada')===info.mcc_name);
  if(candidates.length!==1) throw new Error('A identidade da campanha não é única na base operacional.');
  const campaign=candidates[0], id=String(campaign.id), action=actions?.get?.(id),start=diary.requested_period.start_date,end=diary.requested_period.end_date;
  const inRange=date=>/^\d{4}-\d{2}-\d{2}$/.test(String(date||''))&&(!start||date>=start)&&(!end||date<=end);
  const googleId=String(action?.campaignId||''),name=String(info.campaign_name||'').trim();
  const snapshot=tracking?.snapshot,report=snapshot?.report,attributions=tracking?.attributions||new Map();
  const selectedTracking=tracking?.available&&Array.isArray(report?.saleDetails)?report.saleDetails.filter(s=>{
    const attribution=attributions.get(String(s.saleKey||'').toLowerCase())||s.campaignAttribution;
    const date=String(s.conversionAtUtc||s.receivedAtUtc||'').slice(0,10);
    return inRange(date)&&attribution?.status==='matched'&&String(attribution.campaignId||'')===googleId&&String(attribution.campaignName||'').trim()===name&&/^[1-9]\d*$/.test(googleId);
  }):[];
  const trackingRows=selectedTracking.map((s,index)=>({reference:index+1,conversion_at_utc:s.conversionAtUtc||null,received_at_utc:s.receivedAtUtc||null,currency:String(s.currency||''),payout_amount:s.payoutAmount==null?null:Number.isFinite(Number(s.payoutAmount))?Number(s.payoutAmount):null,google_ads_status:String(s.googleAdsStatus||'unknown')}));
  const historicalMatches=(tracking?.historicalAttributions||[]).filter(item=>{const a=item?.campaignAttribution,date=String(item?.sale?.conversionAtUtc||item?.sale?.receivedAtUtc||'').slice(0,10);return a?.status==='matched'&&/^[1-9]\d*$/.test(googleId)&&String(a.campaignId||'')===googleId&&String(a.campaignName||'').trim()===name&&inRange(date)});
  const historicalRows=historicalMatches.map(item=>({conversion_at_utc:item.sale?.conversionAtUtc||null,received_at_utc:item.sale?.receivedAtUtc||null,saved_at_utc:item.savedAtUtc||null,in_current_report:selectedTracking.some(s=>String(s.saleKey||'').toLowerCase()===String(item.saleKey||'').toLowerCase())}));
  const keys=new Set(selectedTracking.map(s=>String(s.saleKey||'').toLowerCase()).filter(Boolean));
  const billingKey=s=>{for(const value of [s.external_id,s.source_ref,s.sale_id]){const match=String(value||'').toLowerCase().match(/^(?:external:)?gurumedia_postback:([0-9a-f-]{36})$/);if(match)return match[1]}return ''};
  historicalRows.forEach((row,index)=>{const key=String(historicalMatches[index]?.saleKey||'').toLowerCase();const matches=key&&billing?.available?(billing.rows||[]).filter(s=>s.source==='gurumedia_postback'&&billingKey(s)===key):[];row.billing_match=billing?.available?{count:matches.length,records:matches.map(s=>({sale_date:s.sale_date||null,active:s.active!==false,campaign_link:!s.campaign_id?'unlinked':String(s.campaign_id)===id?'this_campaign':'other_campaign',currency_usd:validAmount(s.value_usd),currency_brl:validAmount(s.value_brl),payment_status:String(s.payment_status||'')}))}:null});
  const rows=billing?.available?(billing.rows||[]).filter(s=>inRange(String(s.sale_date||''))&&(String(s.campaign_id||'')===id||(!s.campaign_id&&s.source==='gurumedia_postback'&&keys.has(billingKey(s))))):[];
  const billingRows=rows.filter(s=>s.source==='gurumedia_postback'||s.source==='mcc_conversion_aggregate').map(s=>{const key=billingKey(s),index=key?selectedTracking.findIndex(item=>String(item.saleKey||'').toLowerCase()===key):-1;return{date:s.sale_date,source:s.source,association:s.campaign_id?'campaign_id':'tracking_sale_key',tracking_reference:index>=0?index+1:null,active:s.active!==false,conversion_count:s.conversion_count==null?null:Number.isFinite(Number(s.conversion_count))?Number(s.conversion_count):null,value_brl:validAmount(s.value_brl),value_usd:validAmount(s.value_usd),linked_to_google_ads:Boolean(s.mcc_match_aggregate_id),payment_status:String(s.payment_status||'')}});
  const coverage=trackingCoverage(report,start,end),warnings=[coverage.warning];
  if(report?.saleDetailsTruncated===true)warnings.push('Os detalhes de vendas do Tracking estão truncados; a lista pode estar incompleta.');
  return {campaign:info,requested_period:diary.requested_period,google_ads_diary:{base_updated_at:base.atualizado_em||null,daily_rows:diary.daily_rows.map(r=>({date:r.date,conversions:r.conversions,commission_brl:r.commission_brl,sources:r.sources})),daily_rows_truncated:diary.daily_rows_truncated,summary:{conversions:info.summary.conversions,commission_brl:info.summary.commission_brl}},billing:{status:billing?.available?'available':'unavailable',records:billingRows},tracking:{status:tracking?.available?(report?(googleId?(Array.isArray(report.saleDetails)?'available':'details_unavailable'):'campaign_mapping_unavailable'):'no_snapshot'):'unavailable',saved_at_utc:snapshot?.savedAtUtc||null,report_start_date:report?.startDate||null,report_end_date:report?.endDate||null,coverage_status:coverage.status,details_truncated:report?.saleDetailsTruncated===true,records:trackingRows,historical_attributions:{status:!tracking?.available?'unavailable':!googleId?'campaign_mapping_unavailable':!Array.isArray(tracking?.historicalAttributions)?'unavailable':'available',records:historicalRows}},warnings,notes:['Somente leitura; nenhuma vinculação foi criada.','Faturamento inclui apenas registros com campanha vinculada ou chave da venda encontrada no Tracking; outros registros podem estar ausentes.','Datas do Diário e Faturamento usam o calendário da fonte; vendas do Tracking são filtradas pela data UTC da conversão (ou recebimento).','Atribuições históricas são cópias locais e não confirmam pagamento nem situação atual da venda.','Vínculo no Faturamento não confirma pagamento; status processado não garante correspondência individual com agregado.']};
}
