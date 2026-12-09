import {aggregateDeliveryPerformance} from './performance-domain.mjs';
const definitions=[['investment','Investimento · BRL'],['impressions','Impressões'],['clicks','Cliques Google'],['conversions','Conversões'],['conversionValue','Valor de conversão · BRL']];
const formatter=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2});
const money=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
function format(value,key){return value==null?'—':(['investment','conversionValue'].includes(key)?money:formatter).format(value);}
function dateLabel(value){return value?value.split('-').reverse().join('/'):'—';}
async function openExistingDatabase() {
  if(!globalThis.indexedDB?.databases)throw Error('Não foi possível confirmar a existência da base local para leitura.');
  if(!(await indexedDB.databases()).some(db=>db.name==='painel-campanhas'))throw Error('Base operacional ainda não disponível neste navegador.');
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open('painel-campanhas');
    request.onupgradeneeded=()=>{request.transaction.abort();reject(Error('A base mudou durante a leitura.'));};
    request.onerror=()=>reject(Error('Não foi possível abrir a base operacional.'));
    request.onsuccess=()=>{const db=request.result;if(!db.objectStoreNames.contains('bases')){db.close();reject(Error('Base operacional indisponível.'));return;}resolve(db);};
  });
}
export function mountDeliveryPerformance(root,{readBase}={}) {
  const stats=root.querySelector('[data-performance-stats]'), note=root.querySelector('[data-performance-note]'), detail=root.querySelector('[data-performance-detail]'), button=root.querySelector('[data-performance-refresh]');
  let current=null, signature='', version=0;
  const loadBase=readBase || (async()=>{
    const {base}=await globalThis.CampaignBaseReader.read({openDatabase:openExistingDatabase});
    if(base?.schema!==globalThis.CampaignDatabase.SCHEMA)throw Error('Base operacional ausente ou incompatível.');
    let projected=globalThis.CampaignDatabase.operationalProjection(base,base.manifesto_atual);
    if(globalThis.GoogleAdsSourcePreference?.read()!=='api')return {base:projected,source:'Diário operacional · MCC'};
    const statusIndex=globalThis.OverviewDomain.latestCompleteApiCampaignStatuses(base);
    projected=globalThis.CampaignDatabase.googleAdsApiOperationalProjection(projected);
    return {base:projected,statusIndex,source:'Diário operacional · projeção Google Ads API'};
  });
  const el=(tag,text,cls)=>{const node=document.createElement(tag);if(cls)node.className=cls;node.textContent=text;return node;};
  function display(result,source) {
    stats.replaceChildren();
    for(const [key,label] of definitions) {
      const metric=result.metrics[key], card=el('div','','performance-item');
      card.append(el('span',label),el('strong',format(metric.total,key)),el('small',metric.observed ? metric.observed+' registro(s) com valor' : 'Sem valor observado'));
      stats.append(card);
    }
    const statusCard=el('div','','performance-item');
    statusCard.append(el('span','Campanhas · status na base'),el('strong',`${result.statuses.active} ativas`),el('strong',`${result.statuses.paused} pausadas`),el('small',result.statuses.unknown ? `${result.statuses.unknown} sem status na base` : ''));
    stats.append(statusCard);
    const interval=result.period ? dateLabel(result.period.from)+' a '+dateLabel(result.period.to) : 'sem datas observadas';
    const updated=Number.isFinite(Date.parse(result.updatedAt)) ? new Date(result.updatedAt).toLocaleString('pt-BR') : 'não informada';
    note.textContent=`Período observado: ${interval} · ${result.withData}/${result.linked} campanha(s) com dados · Fonte: ${source} · Base atualizada: ${updated}. Totais são valores observados e podem estar incompletos.`;
    detail.replaceChildren();
    if(result.unidentified || result.conflicts)detail.append(el('p',`${result.unidentified} campanha(s) sem identidade válida · ${result.conflicts} com vínculo ou datas conflitantes excluídos do cálculo.`));
    if(!result.campaigns.length)detail.append(el('p','Nenhuma campanha vinculada disponível para detalhar.'));
    for(const campaign of result.campaigns) {
      const row=el('div','','performance-campaign');
      row.append(el('strong',campaign.name),el('small',`Conta ${campaign.account.slice(-4)} · ${campaign.state} · ${campaign.days} dia(s) com dados`));
      const values=definitions.map(([key,label])=>label+': '+format(campaign.metrics[key].total,key)).join(' · ');
      row.append(el('small',values));detail.append(row);
    }
  }
  async function refresh() {
    const request=++version, selection=current;
    stats.replaceChildren();detail.replaceChildren();button.disabled=false;
    if(!selection){note.textContent='Selecione uma entrega.';return;}
    if(selection.ambiguous){note.textContent='Há mais de um lote vinculado; resolva a associação antes de somar o desempenho.';return;}
    if(!Array.isArray(selection.campaigns) || !selection.campaigns.length){note.textContent='Nenhuma campanha vinculada disponível para calcular o desempenho.';return;}
    note.textContent='Lendo dados já salvos no Hub…';button.disabled=true;
    try {const snapshot=await loadBase();if(request!==version)return;display(aggregateDeliveryPerformance(snapshot.base,selection.campaigns,snapshot.statusIndex),snapshot.source);}
    catch(error){if(request===version)note.textContent=error?.message||'Não foi possível ler o desempenho.';}
    finally{if(request===version)button.disabled=false;}
  }
  button.addEventListener('click',()=>void refresh());
  if(typeof BroadcastChannel!=='undefined'){
    const channel=new BroadcastChannel('painel-campanhas');
    channel.addEventListener('message',event=>{if(['base-updated','google-ads-auto-capture-updated','provisional-sale-updated'].includes(event.data?.type))void refresh();});
  }
  return {show(id,progress,centralCampaigns) {
    const campaigns=progress?.batch?.campaigns ?? centralCampaigns;
    const next=id?{ambiguous:!!progress?.ambiguous,campaigns}:null;
    const nextSignature=JSON.stringify([id,next]);
    if(nextSignature===signature)return;
    signature=nextSignature;current=next;void refresh();
  }};
}

