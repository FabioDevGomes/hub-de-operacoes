import '../../database.js?v=1';
import '../../product-catalog.js?v=1';
import '../../overview-domain.js?v=47';
import '../../tested-products/domain.js?v=16';
import { readTestedProductSalesSources, buildLocalTestedProducts } from '../../tested-products/local-sales-sources.mjs?v=3';
import { indexTestedProductSales, matchTestedProductSales } from './tested-product-sales-match.mjs?v=1';

export function mountTestedProductSalesColumn({document=globalThis.document}={}){
  const table=document.querySelector('.offer-table-surface table'),body=table?.querySelector('tbody'),lastHeader=table?.querySelector('th[data-col="lastSeen"]');
  if(!body||!lastHeader)return {renderRows(){},async refresh(){},destroy(){}};
  let header=table.querySelector('th[data-col="sales"]');if(!header){header=document.createElement('th');header.dataset.col='sales';lastHeader.before(header)}
  let offers=[],index=null,loading=true,failed=false,requestId=0;
  function renderRows(next){
    if(Array.isArray(next))offers=next;
    header.textContent='Vendas';header.title='Total consolidado exibido em Produtos Testados; associação por nome exato ou semelhante.';
    const hidden=document.querySelector('#columnMenu input[data-column="sales"]')?.checked===false;header.classList.toggle('hidden-column',hidden);
    const byId=new Map(offers.map(offer=>[String(offer.offerId),offer]));
    for(const row of body.querySelectorAll('tr[data-offer]')){
      row.querySelector('td[data-col="sales"]')?.remove();const cell=document.createElement('td');cell.dataset.col='sales';cell.className='number';cell.classList.toggle('hidden-column',hidden);
      const offer=byId.get(String(row.dataset.offer||'')),match=index&&offer?matchTestedProductSales(offer.productName||offer.productKey,index):null;
      if(loading){cell.textContent='…';cell.title='Carregando vendas consolidadas locais.'}
      else if(failed){cell.textContent='—';cell.title='Não foi possível ler as vendas consolidadas locais.'}
      else if(match?.status==='matched'){cell.textContent=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2}).format(match.sales);cell.title=match.approximate?`Nome semelhante em Produtos Testados: ${match.productName}. Mesmo total exibido nessa tela.`:'Mesmo total exibido em Produtos Testados.'}
      else if(match?.status==='ambiguous'){cell.textContent='Ambíguo';cell.title='Há mais de um produto com este nome; nenhuma venda foi associada.'}
      else {cell.textContent='—';cell.title='Produto ou total de vendas indisponível em Produtos Testados.'}
      const last=row.querySelector('td[data-col="lastSeen"]');if(last)last.before(cell);else row.append(cell);
    }
  }
  async function refresh(){
    const id=++requestId;loading=true;failed=false;renderRows();
    try{
      const sources=await readTestedProductSalesSources();let accountDirectory=null,rate=5.1;
      try{accountDirectory=JSON.parse(localStorage.getItem('hub.google-ads-account-directory:v1')||'null')}catch{}
      try{const quote=JSON.parse(localStorage.getItem('hub:usd-brl-rate:ptax:v1')||'null');if(Number(quote?.rate)>0)rate=Number(quote.rate)}catch{}
      const referenceDate=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date());
      const products=buildLocalTestedProducts({sources,accountDirectory,exchangeRate:rate,projectionExchangeRate:5.1,referenceDate,domains:{campaignDatabase:window.CampaignDatabase,overviewDomain:window.OverviewDomain,productCatalog:window.ProductCatalog,testedProducts:window.TestedProductsDomain}});
      if(id!==requestId)return;index=indexTestedProductSales(products);
    }catch(error){if(id!==requestId)return;index=null;failed=true;console.warn('Não foi possível calcular vendas de Produtos Testados.',error)}
    finally{if(id===requestId){loading=false;renderRows()}}
  }
  const channels=[];for(const name of ['painel-campanhas','hub-tracking-gurumedia-sales','hub-billing-overview-sync-v1'])try{const channel=new BroadcastChannel(name);channel.addEventListener('message',()=>void refresh());channels.push(channel)}catch{}
  const onPageShow=()=>void refresh();globalThis.addEventListener?.('pageshow',onPageShow);void refresh();
  return{renderRows,refresh,destroy(){requestId++;channels.forEach(channel=>channel.close());globalThis.removeEventListener?.('pageshow',onPageShow)}};
}
