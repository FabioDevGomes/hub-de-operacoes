import { getCampaignDailyHistory } from './campaign-analysis-domain.mjs?v=3';

// Apenas campos necessários para reconstruir contagens e vínculos; não expõe IDs ou dados privados.
const FIELDS = new Set(['active','conversion_count','value_brl','value_usd','sale_date','source','source_period','confirmation_status','mcc_match_aggregate_id','mcc_match_confirmed_at']);
export function getBillingAudit({base, sales, audit}, args={}) {
  const start=String(args.start_date||''), end=String(args.end_date||'');
  const valid=d=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&!Number.isNaN(Date.parse(d+'T00:00:00Z'))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
  if(!valid(start)||!valid(end)||start>end) throw new Error('Informe um período UTC válido para os eventos de auditoria.');
  if(!Number.isInteger(args.limit ?? 200)||(args.limit ?? 200)<1||(args.limit ?? 200)>500) throw new Error('Limite deve ser entre 1 e 500.');
  const info=getCampaignDailyHistory(base,{campaigns:[args.campaign],max_daily_rows:1});
  if(info.not_found.length||info.ambiguous.length)return {campaigns:info.campaigns,not_found:info.not_found,ambiguous:info.ambiguous};
  const c=info.campaigns[0];
  const matches=(base.campanhas||[]).filter(x=>String(x.nome_mcc||'').trim()===c.campaign_name&&String(x.conta_id||'').replace(/\D/g,'').slice(-4)===String(c.account_suffix||'')&&String((base.mccs||[]).find(m=>String(m.id)===String(x.mcc_id))?.nome||x.mcc_nome||'MCC não identificada')===c.mcc_name);
  if(matches.length!==1)throw new Error('A identidade da campanha não é única.');
  if(!sales||!audit)return {campaign:c,status:'unavailable',events:[],warning:'Stores de Faturamento indisponíveis; ausência não significa ausência de eventos.'};
  const selected=sales.filter(x=>String(x.campaign_id||'')===String(matches[0].id));
  const byId=new Map(selected.map((s,i)=>[String(s.sale_id),{reference:i+1,source:s.source||null,sale_date:s.sale_date||null,active:s.active!==false}]));
  const events=audit.filter(x=>x.entity==='sale'&&byId.has(String(x.entity_id))&&String(x.created_at||'').slice(0,10)>=start&&String(x.created_at||'').slice(0,10)<=end).map(x=>({at_utc:x.created_at||null,action:x.action||null,sale:byId.get(String(x.entity_id)),changes:(Array.isArray(x.changes)?x.changes:[]).filter(y=>FIELDS.has(y.field)).map(y=>({field:y.field,old_value:y.field==='mcc_match_aggregate_id'?Boolean(y.old_value):y.old_value??null,new_value:y.field==='mcc_match_aggregate_id'?Boolean(y.new_value):y.new_value??null}))})).sort((a,b)=>String(a.at_utc).localeCompare(String(b.at_utc)));
  const limit=args.limit??200;
  return {campaign:c,status:'available',period_utc:{start_date:start,end_date:end},total_events:events.length,truncated:events.length>limit,events:events.slice(0,limit),notes:['Somente leitura. Datas filtram eventos UTC, não a data da venda.','Somente vendas atualmente vinculadas à campanha são incluídas; registros sem vínculo ou removidos podem não aparecer.','Estado atual da venda não prova seu estado anterior; use as alterações registradas.']};
}
