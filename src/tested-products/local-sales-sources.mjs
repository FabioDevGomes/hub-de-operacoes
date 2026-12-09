import '../storage/campaign-base-reader.js?v=1';
import { openDatabase } from '../storage/hub-database.mjs?v=1';
import { readGuruMediaSalesSnapshot } from '../tracking/tracking-gurumedia-storage.mjs?v=4';
import { queryAllSales } from '../billing/billing-storage.mjs?v=21';
import '../overview/campaign-action-inventory.js?v=1';
import '../overview/gurumedia-finance-by-date.js?v=1';
import { buildGuruMediaCampaignDisplay } from '../tracking/gurumedia-campaign-display.mjs?v=4';
import { payoutInBrl, reconciledGuruMediaDates } from '../overview/gurumedia-sales-projection.mjs?v=7';
import { aggregateBillingRevenueByCampaign } from '../billing/billing-domain.mjs?v=15';

// Read existing local sources only; no migrations, network calls or writes.
// A missing base is not an empty product list and a failed read must propagate.
export async function readTestedProductSalesSources({
  readBase = () => globalThis.CampaignBaseReader.read({ openDatabase, includeCatalog: true }),
  readGuruMedia = readGuruMediaSalesSnapshot,
  readBilling = queryAllSales,
} = {}) {
  const [snapshot, guruMedia, billingSales] = await Promise.all([readBase(), readGuruMedia(), readBilling()]);
  if (!snapshot?.base) throw new Error('Base local de campanhas indisponível.');
  if (!Array.isArray(billingSales)) throw new Error('Vendas do Faturamento indisponíveis.');
  return { base: snapshot.base, catalog: snapshot.catalog ?? null, guruMedia: guruMedia ?? null, billingSales };
}

// Inputs must come from one completed local read; callers supply the exact
// campaign IDs present in the shared operational projection.
export function buildLocalGuruMediaSalesRows({base,operationalDatabase=base,guruMedia,billingSales,campaignIds,accountDirectory,exchangeRate,overviewDomain}) {
  if (!base || !Array.isArray(billingSales) || !Array.isArray(campaignIds) || !overviewDomain) throw new Error('Dados insuficientes para a projeção de vendas.');
  const actions=globalThis.CampaignActionInventory.build(base,overviewDomain);
  const projection=buildGuruMediaCampaignDisplay({report:guruMedia?.report,savedAtUtc:guruMedia?.savedAtUtc,campaignActions:actions,accountDirectory,firstSaleSales:guruMedia?.firstSaleSales||[]});
  const finance=globalThis.GuruMediaFinanceByDate,index=finance.buildIndex(projection,billingSales),dailyByCampaign=new Map();
  for(const row of operationalDatabase?.diario||[]){const id=String(row?.campanha_id||''),date=String(row?.data||'');if(!id||!date)continue;const days=dailyByCampaign.get(id)||new Map();days.set(date,{conversions:row?.celulas?.F?.value,commission:row?.celulas?.P?.value});dailyByCampaign.set(id,days)}
  return [...new Set(campaignIds.map(String).filter(Boolean))].map(campaignId=>{
    const sales=index.salesByCampaign.get(campaignId)||[],matched=reconciledGuruMediaDates(sales,dailyByCampaign.get(campaignId)||new Map(),exchangeRate,{billingSales,campaignId}),rows=billingSales.filter(sale=>sale?.active!==false&&String(sale?.campaign_id||'')===campaignId);
    const byDate=finance.financeByDate({campaignId,index,billingRows:rows,saleKey:finance.saleKey,billingSaleKey:finance.billingSaleKey,isOverridden:finance.isOverridden,payoutInBrl,aggregateBilling:aggregateBillingRevenueByCampaign,exchangeRate});
    return {campaignId,guruMediaSalesCount:[...byDate].reduce((sum,[date,value])=>sum+(matched.has(date)?0:value.count),0)};
  });
}

export function buildLocalTestedProducts({sources,accountDirectory,exchangeRate,projectionExchangeRate,sourceMode='api',referenceDate,domains}) {
  const {campaignDatabase,overviewDomain,productCatalog,testedProducts}=domains||{};
  if (!sources?.base || !campaignDatabase || !overviewDomain || !productCatalog || !testedProducts || !referenceDate) throw new Error('Fontes insuficientes para calcular produtos testados.');
  const base=campaignDatabase.normalize(sources.base),manifest=base.manifesto_atual;
  if (!manifest) throw new Error('Manifesto local indisponível.');
  let database=campaignDatabase.operationalProjection(base,manifest);
  if(sourceMode==='api')database=campaignDatabase.googleAdsApiOperationalProjection(database);
  const currentManifest=database.manifesto_atual||manifest,context=testedProducts.buildSalesContext({database,manifest:currentManifest,exchangeRate:projectionExchangeRate,overviewDomain,campaignDatabase});
  const storedForCampaign=overviewDomain.storedCampaignLookup(database.campanhas||[],sourceMode),statusLookup=overviewDomain.storedCampaignLookup(base.campanhas||[],'api'),statusIndex=overviewDomain.latestCompleteApiCampaignStatuses(base);
  const states=testedProducts.buildCampaignStates({manifest:currentManifest,storedCampaigns:database.campanhas||[],storedForCampaign,campaignDatabase,sourceMode,apiOperationalCampaignStatus:item=>testedProducts.apiOperationalCampaignStatus(item,{sourceMode,storedLookup:statusLookup,statusIndex}),valueOf:value=>value?.valor??null});
  context.campaigns=[...states.current,...states.paused];
  const customerIdDigits=value=>{const digits=String(value??'').replace(/\D/g,'');return /^\d{10}$/.test(digits)?digits:''};
  const rows=testedProducts.campaignRows({context,sourceMode,overviewDomain,customerIdDigits});
  const campaignIds=rows.map(row=>overviewDomain.storedCampaignForSource(database.campanhas||[],row,sourceMode)?.id).filter(Boolean);
  const overviewRows=buildLocalGuruMediaSalesRows({base,operationalDatabase:database,guruMedia:sources.guruMedia,billingSales:sources.billingSales,campaignIds,accountDirectory,exchangeRate,overviewDomain});
  const metricDates=sourceMode==='api'?{d0:referenceDate,d1:overviewDomain.previousIsoDate(referenceDate)}:overviewDomain.manifestPeriodDates(base,manifest);
  return testedProducts.buildProductsFromProjection({context,activeCampaigns:currentManifest.campanhas||[],currentActiveCampaigns:rows.filter(row=>row._status==='ativa'),metricDates,overviewRows,catalog:productCatalog.normalize(sources.catalog),firstSaleClicksByCampaign:new Map(),referenceDate:metricDates.d0||metricDates.d1||referenceDate,getProductName:testedProducts.testedProductName,getCampaignIdentity:value=>testedProducts.campaignIdentity(value,{database:base,dates:metricDates}),getCampaignSheet:testedProducts.campaignSheet});
}
