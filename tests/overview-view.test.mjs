import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {test,after} from 'node:test';
import {createRoot,format} from './helpers/view-dom.mjs';
const timers=new Set();
const testSetTimeout=(callback,delay,...args)=>{const timer=setTimeout(()=>{timers.delete(timer);callback(...args)},delay);timer.unref();timers.add(timer);return timer};
const testClearTimeout=timer=>{timers.delete(timer);clearTimeout(timer)};
const testSetInterval=(callback,delay,...args)=>{const timer=setInterval(callback,delay,...args);timer.unref();timers.add(timer);return timer};
const testClearInterval=timer=>{timers.delete(timer);clearInterval(timer)};
after(()=>{for(const timer of timers){clearTimeout(timer);clearInterval(timer)}timers.clear()});
const context=vm.createContext({window:{},setTimeout:testSetTimeout,clearTimeout:testClearTimeout,setInterval:testSetInterval,clearInterval:testClearInterval});
vm.runInContext(await readFile(new URL('../src/overview/campaign-status-domain.js',import.meta.url),'utf8'),context);
context.window.CampaignStatusDomain=context.CampaignStatusDomain;
vm.runInContext(await readFile(new URL('../src/overview-domain.js',import.meta.url),'utf8'),context);
vm.runInContext(await readFile(new URL('../src/overview/view.js',import.meta.url),'utf8'),context);
const domain=context.window.OverviewDomain,view=context.window.OverviewView;
const overviewTemplate=await readFile(new URL('../src/overview/template.html',import.meta.url),'utf8');
test('campaign adjustment error X is shifted upward by exactly two pixels',async()=>{const css=await readFile(new URL('../src/overview/overview.css',import.meta.url),'utf8');assert.match(css,/\.totals-table \.overview-campaign-analysis-error\{[^}]*position:relative;top:-2px/)});
const [overviewDomainSource,overviewViewSource]=await Promise.all(['overview-domain.js','overview/view.js'].map(file=>readFile(new URL('../src/'+file,import.meta.url),'utf8')));
const row=(name,status,investment,extra={})=>({
  c:{nome_campanha_exato:name,_status:status,_pausedAt:'2026-09-29',_lastSeen:'2026-09-28'},
  identity:{name,dateLabel:'29/09',dateSort:'2026-09-29'},campaignId:'id-'+name,pausedAt:'2026-09-29',
  totals:{investment,impressions:0,clicks:0,conversions:0},d0Totals:{investment,impressions:0,clicks:0},
  roi:null,profit:null,zeroDays:0,...extra
});
function setup(rows,preferences,actionOverrides={},viewToUse=view,domainToUse=domain){
  const dom=createRoot();dom.root.classList=dom.get('__root__').classList;
  const state={totalsMode:'consolidated',sortKey:'current',sortDir:'desc',campaignStatusFilter:'active',rate:5.1234,exchangeRateQuote:{rate:5.1234,status:'ok',isStale:false,isFallback:false,quoteDate:'2026-10-13'}};
  const calls=[],snapshot={rows,activeCount:rows.filter(r=>r.c._status!=='pausada').length,
    pausedCount:rows.filter(r=>r.c._status==='pausada').length,pausedTodayCampaigns:[],pausedTodayDate:'2026-09-30',referenceDate:'2026-09-30',
    manifestCampaignCount:54,manifestCaptureInfo:{timestamp:'2026-09-30T13:25:00Z',source:'capture'},baseRecordCount:4427,baseUpdatedLabel:'05/10/2026, 14:57',mccImportUpdates:[{id:'111-111-1111',name:'MCC E-com',timestamp:'2026-10-05T17:57:00Z',source:'import'},{id:'222-222-2222',name:'MCC Nutra',timestamp:'2026-10-05T18:40:00Z',source:'import'}],pendingSaleCount:1,fractionalSaleCount:0,fractionalValuePendingItems:[],
    dates:{d0:'2026-09-30',d1:'2026-09-29'},d1Totals:[{investment:0,impressions:10,clicks:null},{investment:null,impressions:0,clicks:2}]};
  const controller=viewToUse.mount({root:dom.root,state,getSnapshot:()=>snapshot,domain:domainToUse,format,preferences,
    actions:{showProduct:(...args)=>calls.push(['product',...args]),editMinimumRoi:(...args)=>calls.push(['roi',...args]),confirmFractionalValue:(...args)=>calls.push(['fractional',...args]),refreshExchangeRate:()=>calls.push(['refresh-rate']),getDuplicateCampaignGroups:()=>({groups:[],unverifiableCount:0}),...actionOverrides}});
  return {...dom,state,snapshot,calls,controller};
}
test('pausa manual confirmada permanece em Ativas com indicador laranja',()=>{
  const instant=new Date(Date.now()-3600000).toISOString();
  const action={managerCustomerId:'1234567890',customerId:'1111111111',campaignId:'987',campaignStatus:'PAUSED',observedAt:instant};
  const campaign=row('Campanha manual','pausada',10,{googleAdsCampaignAction:action});
  const s=setup([campaign]);
  s.snapshot.manualPauseHistory=[{eventType:'manual_pause',status:'completed',completedAtUtc:instant,changes:[{campaignInternalId:campaign.campaignId,managerCustomerId:action.managerCustomerId,customerId:action.customerId,campaignId:action.campaignId}]}];
  s.controller.render();
  assert.match(s.get('#totalsBody').innerHTML,/overview-manual-pause-badge/);
  assert.match(s.get('#totalsBody').innerHTML,/Pausa manual confirmada pelo Hub/);
});
test('pausa manual antiga não fica em Ativas e confirmação de outra conta não é usada',()=>{
  const instant=new Date(Date.now()-30*3600000).toISOString();
  const action={managerCustomerId:'1234567890',customerId:'1111111111',campaignId:'987',campaignStatus:'PAUSED',observedAt:instant};
  const campaign=row('Campanha manual antiga','pausada',10,{googleAdsCampaignAction:action});
  const s=setup([campaign]);
  s.snapshot.manualPauseHistory=[{eventType:'manual_pause',status:'completed',completedAtUtc:instant,changes:[{campaignInternalId:campaign.campaignId,managerCustomerId:action.managerCustomerId,customerId:action.customerId,campaignId:action.campaignId}]}];
  s.controller.render();
  assert.doesNotMatch(s.get('#totalsBody').innerHTML,/overview-manual-pause-badge/);
  const s2=setup([row('Campanha outra conta','pausada',10,{googleAdsCampaignAction:action})]);
  s2.snapshot.manualPauseHistory=[{eventType:'manual_pause',status:'completed',completedAtUtc:new Date().toISOString(),changes:[{campaignInternalId:'id-Campanha outra conta',managerCustomerId:action.managerCustomerId,customerId:'9999999999',campaignId:action.campaignId}]}];
  s2.controller.render();
  assert.doesNotMatch(s2.get('#totalsBody').innerHTML,/overview-manual-pause-badge/);
});
test('campaign analysis check is the final marker after the existing campaign dots',()=>{
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const rows=['Campanha A','Campanha B'].map(name=>row(name,'ativa',10,{productKey:'produto-compartilhado',totals:{investment:10,impressions:5,clicks:1,conversions:0},d0Totals:{investment:10,impressions:name==='Campanha A'?12:5,clicks:1,date:today}}));
  const s=setup(rows);
  s.snapshot.campaignAnalysisIndicators=[{campaignId:'id-Campanha A',occurredAtUtc:new Date().toISOString(),action:'CPA aumentado em 2%'}];
  context.__hubGetCampaignImpressionNotificationForToday=({campaignInternalId})=>campaignInternalId==='id-Campanha A'?{threshold:10,impressions:12}:null;
  try{
    s.controller.render();
    const markup=s.get('#totalsBody').innerHTML.match(/<tr[^>]*data-campaign="Campanha A"[^>]*>(.*?)<\/tr>/)[1];
    const markers=['overview-campaign-impression-alert-dot','d0-product-duplicate-dot','consolidated-product-click-dot','overview-campaign-analysis-check'].map(name=>markup.indexOf(name));
    assert.ok(markers.every(index=>index>=0),'a notificação, os indicadores de produto e a análise devem estar presentes');
    assert.deepEqual(markers,[...markers].sort((a,b)=>a-b),'o check de análise fica por último, à direita dos outros indicadores');
    assert.match(markup,/aria-label="Última análise de campanha: CPA aumentado em 2%/);
  }finally{delete context.__hubGetCampaignImpressionNotificationForToday}
});
test('bolinha azul usa o limite configurado e impressões D0 de hoje, sem depender de notificação recebida',()=>{
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const preferences={getItem:key=>key==='hub:google-ads-impression-notification:threshold:v1'?JSON.stringify({threshold:10}):null};
  const rows=[row('No limite','ativa',0,{d0Totals:{date:today,impressions:10}}),row('Acima','ativa',0,{d0Totals:{date:today,impressions:19}}),row('Abaixo','ativa',0,{d0Totals:{date:today,impressions:9}}),row('Antiga','ativa',0,{d0Totals:{date:'2020-01-01',impressions:19}}),row('Ausente','ativa',0,{d0Totals:{date:today,impressions:null}})];
  const s=setup(rows,preferences);s.controller.render();
  const html=s.get('#totalsBody').innerHTML,markup=name=>html.match(new RegExp(`<tr[^>]*data-campaign="${name}"[^>]*>(.*?)</tr>`))[1];
  for(const name of ['No limite','Acima'])assert.match(markup(name),/overview-campaign-impression-alert-dot/);
  for(const name of ['Abaixo','Antiga','Ausente'])assert.doesNotMatch(markup(name),/overview-campaign-impression-alert-dot/);
  assert.match(markup('Acima'),/19 impressões em D0 · limite: 10/);
});
test('confirmed analysis survives a subsequent table render',()=>{
  const s=setup([row('Campanha A','ativa',10)]);s.controller.render();
  s.controller.recordCampaignAnalysisIndicator({campaignId:'id-Campanha A',occurredAtUtc:new Date().toISOString(),action:'Avaliação de termos de pesquisa'});
  s.controller.render();assert.match(s.get('#totalsBody').innerHTML,/overview-campaign-analysis-check/);
});
test('campaign rows do not show the situation hint when the status column is hidden',()=>{
  const columns=domain.totalsColumns('consolidated').map(([key])=>key).filter(key=>key!=='status');
  const values=new Map([['hub:overview:visible-columns:v7',JSON.stringify(columns)]]),preferences={getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,String(value))};
  const paused=row('Pausada','pausada',0),s=setup([paused],preferences);
  s.state.campaignStatusFilter='all';
  s.controller.render();
  const markup=s.get('#totalsBody').innerHTML.match(/<tr[^>]*data-campaign="Pausada"[^>]*>(.*?)<\/tr>/)[1];
  assert.doesNotMatch(markup,/Situação|overview-hidden-situation-hint/);
});
test('campaign analysis check follows its saved hourly retention and expires without reloading',()=>{
  let now=Date.now();const timers=[];const isolatedContext=vm.createContext({window:{},setTimeout:(callback,delay)=>{const timer={id:timers.length+1,callback,delay,cleared:false};timers.push(timer);return timer.id},clearTimeout:id=>{const timer=timers.find(item=>item.id===id);if(timer)timer.cleared=true},setInterval:testSetInterval,clearInterval:testClearInterval});
  isolatedContext.Date=class extends Date{static now(){return now}};vm.runInContext(overviewDomainSource,isolatedContext);vm.runInContext(overviewViewSource,isolatedContext);
  const localView=isolatedContext.window.OverviewView,localDomain=isolatedContext.window.OverviewDomain,values=new Map(),preferences={getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,String(value))},s=setup([row('Campanha A','ativa',10)],preferences,{},localView,localDomain);
  s.snapshot.campaignAnalysisIndicators=[{campaignId:'id-Campanha A',occurredAtUtc:new Date(now-3600000+10000).toISOString(),action:'CPA aumentado em 2%'}];
  s.controller.render();assert.equal(s.get('#overviewCampaignAnalysisRetentionHours').value,'24');assert.match(s.get('#totalsBody').innerHTML,/overview-campaign-analysis-check/);
  s.get('#overviewCampaignAnalysisRetentionHours').value='1';s.get('#overviewCampaignAnalysisRetentionSave').onclick();
  assert.equal(values.get('hub:overview:campaign-analysis-indicator-retention-hours:v1'),'1');assert.match(s.get('#overviewCampaignAnalysisRetentionStatus').textContent,/Prazo salvo: 1 hora/);assert.match(s.get('#totalsBody').innerHTML,/overview-campaign-analysis-check/);
  const expiry=timers.filter(timer=>!timer.cleared&&timer.delay<=15000).at(-1);assert.ok(expiry?.delay>0,'salvar um prazo menor agenda a expiração correspondente');now+=expiry.delay+50;expiry.callback();
  assert.doesNotMatch(s.get('#totalsBody').innerHTML,/overview-campaign-analysis-check/,'o ícone some automaticamente ao vencer o prazo');
});
test('PTAX control shows the active rate, refreshes on click and marks stale quotes clearly',()=>{
  const s=setup([row('Campanha','ativa',10)]);
  s.controller.render();
  assert.equal(s.get('#usdBrlRateLabel').textContent,'US$ 1 = R$ 5,1234');
  assert.equal(s.get('#usdBrlRateButton').disabled,false);
  s.get('#usdBrlRateButton').onclick();assert.deepEqual(s.calls,[['refresh-rate']]);
  s.state.exchangeRateQuote={rate:5.1,status:'stale',isStale:true,isFallback:false,error:'offline'};s.state.rate=5.1;s.controller.render();
  assert.equal(s.get('#usdBrlRateLabel').textContent,'US$ 1 = R$ 5,1000');
  assert.equal(s.get('#usdBrlRateButton').classList.contains('is-stale'),true);
  assert.match(s.get('#usdBrlRateButton').title,/offline/);
});
test('overview dims observed zero metrics only, including totals, without dimming rounded nonzero or missing values',()=>{
  const zero=setup([row('Zerada','ativa',0)]);
  zero.controller.render();
  const zeroRow=zero.get('#totalsBody').innerHTML.match(/<tr[^>]*data-campaign="Zerada"[^>]*>(.*?)<\/tr>/)[1];
  for(const column of ['imp','clicks','conv']){
    assert.match(zeroRow,new RegExp(`data-column="${column}" class="num overview-zero-value">0<\\/td>`));
    assert.match(zero.get('#totalsFoot').innerHTML,new RegExp(`data-column="${column}" class="num overview-zero-value"[^>]*>0<\\/td>`));
  }

  const other=setup([row('Outros','ativa',1,{totals:{investment:1,impressions:0.000001,clicks:2,conversions:null}})]);
  other.controller.render();
  const otherRow=other.get('#totalsBody').innerHTML.match(/<tr[^>]*data-campaign="Outros"[^>]*>(.*?)<\/tr>/)[1];
  assert.match(otherRow,/data-column="imp" class="num">0<\/td>/,'pequeno valor não zero permanece realçado mesmo se a apresentação o arredonda');
  assert.match(otherRow,/data-column="clicks" class="num">2<\/td>/);
  assert.match(otherRow,/data-column="conv" class="num">—<\/td>/,'ausência não recebe o estilo de zero');
  assert.doesNotMatch(other.get('#totalsFoot').innerHTML,/data-column="imp" class="num overview-zero-value"/);
  assert.doesNotMatch(other.get('#totalsFoot').innerHTML,/data-column="conv" class="num overview-zero-value"/);
});
test('API current qualification is explicit without declaring campaign rejection from a partial reason',()=>{
  const current=row('API atual','ativa',10);
  current.c.google_ads_current_configuration={qualificationLabel:'Não qualificada',primaryStatus:'NOT_ELIGIBLE',primaryStatusReasons:['NO_AD_GROUPS']};
  const s=setup([current]),before=JSON.stringify(current);s.controller.render();
  assert.match(s.get('#totalsBody').innerHTML,/Ativa · Não qualificada/);
  assert.doesNotMatch(s.get('#totalsBody').innerHTML,/Ativa · Reprovada/);
  const removed=row('API removida','pausada',0);removed.c.google_ads_current_configuration={campaignStatus:'REMOVED',qualificationLabel:'Removida'};const removedView=setup([removed]);removedView.controller.render();assert.match(removedView.get('#totalsBody').innerHTML,/Removida/);
  current.c.google_ads_current_configuration.qualificationLabel='Qualificada · <script>';
  s.controller.render();
  assert.match(s.get('#totalsBody').innerHTML,/Qualificada · &lt;script&gt;/);
  assert.equal(JSON.stringify({...current,c:{...current.c,google_ads_current_configuration:{qualificationLabel:'Não qualificada',primaryStatus:'NOT_ELIGIBLE',primaryStatusReasons:['NO_AD_GROUPS']}}}),before,'a renderização não regrava a campanha');
});
test('corner test-limit links follow ROI/commission presence, column visibility and period rerenders without mutation',()=>{
  const budget={limit:200,remaining:190,revenue:240,commissionBrl:100,minimumRoi:20,commissionTestPercent:65,cpaMinimumPercent:80};
  const extra=detail=>({budget:{...budget,...detail},testLimit:{value:200},testRemaining:{value:190}});
  const s=setup([
    row('ROI detail','ativa',10,extra({salesCount:1,cpaPercent:0})),
    row('Commission detail','ativa',10,extra({salesCount:0,cpaPercent:85})),
    row('No detail','ativa',10,extra({salesCount:0,cpaPercent:70})),
    row('No budget','ativa',10)
  ]),before=JSON.stringify(s.snapshot);
  const renderedRow=name=>s.get('#totalsBody').innerHTML.match(new RegExp('<tr[^>]*data-campaign="'+name+'"[^>]*>(.*?)</tr>'))[1];
  for(const mode of ['consolidated','d1','d0']){
    s.state.totalsMode=mode;s.controller.render();
    assert.match(renderedRow('ROI detail'),/data-column="limit" class="num hub-edit-host"[^>]*><span class="test-budget-value">[^<]*<\/span><a class="test-budget-detail test-budget-roi-link hub-corner-edit"/);
    assert.match(renderedRow('Commission detail'),/data-column="limit" class="num hub-edit-host"[^>]*><span class="test-budget-value">[^<]*<\/span><a class="test-budget-detail test-budget-roi-link test-budget-commission-link hub-corner-edit"/);
    for(const name of ['No detail','No budget'])assert.doesNotMatch(renderedRow(name),/test-budget-detail/);
  }
  s.setList('[data-column-choice]',[{columnChoice:'limit'}]);s.controller.render();
  const choice=s.root.querySelectorAll('[data-column-choice]')[0];choice.checked=false;choice.onchange();
  assert.doesNotMatch(s.get('#totalsBody').innerHTML,/data-column="limit"|test-budget-detail/);
  choice.checked=true;choice.onchange();
  assert.match(renderedRow('ROI detail'),/test-budget-detail/);
  assert.match(renderedRow('Commission detail'),/test-budget-detail/);
  s.snapshot.rows[0].budget.salesCount=0;s.snapshot.rows[0].budget.cpaPercent=0;s.controller.render();
  assert.doesNotMatch(renderedRow('ROI detail'),/test-budget-detail/);
  s.snapshot.rows[0].budget.salesCount=1;s.snapshot.rows[0].budget.cpaPercent=0;
  assert.equal(JSON.stringify(s.snapshot),before);assert.deepEqual(s.calls,[]);
});

test('campaign start dates are unique real calendar dates from active campaigns, independent of metrics',()=>{
  const rows=[
    row('Mais recente','ativa',0,{identity:{name:'Mais recente',dateSort:'2026-09-30'}}),
    row('Mais antiga','ativa',0,{identity:{name:'Mais antiga',dateSort:'2025-12-31'}}),
    row('Mesmo dia','ativa',null,{identity:{name:'Mesmo dia',dateSort:'2026-09-30'}}),
    ...['2026-02-29','2026-04-31','2026-13-01','30/09/2026','',null,'<script>'].map(date=>row('Inválida','ativa',0,{identity:{dateSort:date}})),
    row('Pausada','pausada',90,{identity:{dateSort:'2026-09-29'}}),
    row('Histórica','historico',90,{identity:{dateSort:'2026-09-28'}}),
    row('Bissexto','ativa',0,{identity:{dateSort:'2024-02-29'}})
  ],before=JSON.stringify(rows);
  assert.deepEqual([...domain.activeCampaignStartDates(rows)],['2024-02-29','2025-12-31','2026-09-30']);
  assert.equal(JSON.stringify(rows),before);
  assert.equal(domain.campaignDateNavigation(rows,'não existe').date,'');
});

test('finite date navigation skips gaps, starts at both ends from All and never wraps',()=>{
  const rows=['2026-09-01','2026-09-09','2026-09-30'].map(date=>row(date,'ativa',0,{identity:{dateSort:date}}));
  assert.equal(domain.campaignDateNavigation(rows,'',-1).date,'2026-09-30');
  assert.equal(domain.campaignDateNavigation(rows,'',1).date,'2026-09-01');
  assert.equal(domain.campaignDateNavigation(rows,'2026-09-30',-1).date,'2026-09-09');
  const first=domain.campaignDateNavigation(rows,'2026-09-01',-1);
  assert.equal(first.date,'2026-09-01');assert.equal(first.canPrevious,false);assert.equal(first.canNext,true);
  const last=domain.campaignDateNavigation(rows,'2026-09-30',1);
  assert.equal(last.date,'2026-09-30');assert.equal(last.canNext,false);
  const empty=domain.campaignDateNavigation([],null,-1);
  assert.equal(empty.date,'');assert.equal(empty.canPrevious,false);assert.equal(empty.canNext,false);
});

test('campaign date options follow selected status and clear stale selections',()=>{
  const s=setup([
    row('Ativa','ativa',10,{identity:{name:'Ativa',dateSort:'2026-09-20'}}),
    row('Pausada','pausada',0,{identity:{name:'Pausada',dateSort:'2026-09-21'}})
  ]);
  s.state.campaignStatusFilter='all';s.controller.render();
  assert.match(s.get('#campaignStartDate').innerHTML,/2026-09-20/);
  assert.match(s.get('#campaignStartDate').innerHTML,/2026-09-21/);
  s.get('#campaignStartDate').onchange({target:{value:'2026-09-21'}});
  assert.match(s.get('#totalsBody').innerHTML,/data-campaign="Pausada"/);
  s.get('#campaignStatusFilter').onchange({target:{value:'active'}});
  assert.doesNotMatch(s.get('#campaignStartDate').innerHTML,/2026-09-21/);
  assert.equal(s.get('#campaignStartDate').value,'','a data indisponível no filtro ativo volta para Todas');
  assert.match(s.get('#totalsBody').innerHTML,/data-campaign="Ativa"/);
  assert.doesNotMatch(s.get('#totalsBody').innerHTML,/data-campaign="Pausada"|Nenhuma campanha encontrada/);
  s.get('#campaignStatusFilter').onchange({target:{value:'paused'}});
  assert.doesNotMatch(s.get('#campaignStartDate').innerHTML,/2026-09-20/);
  assert.match(s.get('#campaignStartDate').innerHTML,/2026-09-21/);
  assert.match(s.get('#totalsBody').innerHTML,/data-campaign="Pausada"/);
});
test('campaign date options follow the campaign search and clear dates outside its results',()=>{
  const s=setup([
    row('Solar Campaign','ativa',10,{identity:{name:'Solar Campaign',dateSort:'2026-09-20'}}),
    row('Solar Campaign paused','pausada',0,{identity:{name:'Solar Campaign paused',dateSort:'2026-09-21'}}),
    row('Other Campaign','ativa',5,{identity:{name:'Other Campaign',dateSort:'2026-09-22'}})
  ]);
  s.state.campaignStatusFilter='all';s.controller.render();
  s.get('#search').value='Solar';s.get('#search').oninput();
  assert.match(s.get('#campaignStartDate').innerHTML,/2026-09-20/);
  assert.match(s.get('#campaignStartDate').innerHTML,/2026-09-21/);
  assert.doesNotMatch(s.get('#campaignStartDate').innerHTML,/2026-09-22/);
  assert.match(s.get('#campaignStartDate').title,/filtros de status e busca/);
  s.get('#campaignStartDate').onchange({target:{value:'2026-09-21'}});
  assert.match(s.get('#totalsBody').innerHTML,/Solar Campaign paused/);
  s.get('#search').value='Other';s.get('#search').oninput();
  assert.doesNotMatch(s.get('#campaignStartDate').innerHTML,/2026-09-20|2026-09-21/);
  assert.match(s.get('#campaignStartDate').innerHTML,/2026-09-22/);
  assert.equal(s.get('#campaignStartDate').value,'','a seleção é limpa quando a data não corresponde mais à busca');
  assert.match(s.get('#totalsBody').innerHTML,/Other Campaign/);
  assert.doesNotMatch(s.get('#totalsBody').innerHTML,/Solar Campaign/);
});
test('date component filters only campaign rows, composes search/status and keeps all KPIs and period metrics',()=>{
  const s=setup([
    row('Alfa','ativa',10),
    row('Beta','ativa',20,{identity:{name:'Beta',dateLabel:'30/09',dateSort:'2026-09-30'}}),
    row('Pausada Alfa','pausada',90),
    row('Sem data','ativa',0,{identity:{name:'Sem data',dateLabel:'—',dateSort:null}})
  ]),before=JSON.stringify(s.snapshot);
  s.controller.render();const kpis=s.get('#kpis').innerHTML;
  assert.equal(s.get('#campaignStartDate').value,'');
  assert.match(s.get('#totalsBody').innerHTML,/Sem data/,'All preserves undated campaigns');
  s.get('#campaignStartDate').onchange({target:{value:'2026-09-29'}});
  for(const period of ['#totalsConsolidated','#totalsD1','#totalsD0']){
    s.get(period).onclick();
    const markup=s.get('#totalsBody').innerHTML;
    assert.match(markup,/data-campaign="Alfa"/);assert.match(markup,/Pausada Alfa/);
    assert.doesNotMatch(markup,/data-campaign="Beta"|Sem data/);
    assert.match(markup,/paused-row hidden/,'status remains independent');
    assert.equal(s.get('#kpis').innerHTML,kpis);
    assert.equal(s.get('#campaignStartDate').value,'2026-09-29');
  }
  s.get('#campaignStatusFilter').onchange({target:{value:'paused'}});
  assert.match(s.get('#totalsBody').innerHTML,/<tr class="paused-row"/);
  s.get('#search').value='BETA';s.get('#search').oninput();
  assert.match(s.get('#totalsBody').innerHTML,/Nenhuma campanha encontrada/);
  assert.match(s.get('#campaignStartDate').innerHTML,/2026-09-29/,'search never removes available dates');
  s.get('#search').value='';s.get('#search').oninput();
  s.get('#campaignStartDate').onchange({target:{value:''}});
  assert.match(s.get('#totalsBody').innerHTML,/data-campaign="Beta"|Sem data/);
  assert.equal(s.get('#kpis').innerHTML,kpis);
  assert.equal(JSON.stringify(s.snapshot),before);assert.deepEqual(s.calls,[]);
});

test('date arrows, new campaigns, corrections and paused dates refresh from snapshot without saving',()=>{
  const writes=[],s=setup([row('Alfa','ativa',0),row('Beta','ativa',0,{identity:{name:'Beta',dateSort:'2026-09-30'}})],{getItem:()=>null,setItem:(...args)=>writes.push(args)});
  s.controller.render();s.get('#campaignPreviousDate').onclick();
  assert.equal(s.get('#campaignStartDate').value,'2026-09-30');
  assert.equal(s.get('#campaignNextDate').disabled,true);
  s.get('#campaignPreviousDate').onclick();
  assert.equal(s.get('#campaignStartDate').value,'2026-09-29');
  assert.equal(s.get('#campaignPreviousDate').disabled,true);
  s.snapshot.rows.push(row('Nova','ativa',0,{identity:{name:'Nova',dateSort:'2026-10-01'}}));
  s.controller.render();
  assert.match(s.get('#campaignStartDate').innerHTML,/2026-10-01/);
  assert.equal(s.get('#campaignStartDate').value,'2026-09-29','new dates preserve selection');
  s.get('#campaignNextDate').onclick();s.get('#campaignNextDate').onclick();
  assert.equal(s.get('#campaignStartDate').value,'2026-10-01');
  s.snapshot.rows.at(-1).c._status='pausada';s.controller.render();
  assert.equal(s.get('#campaignStartDate').value,'','disappearing selection returns to All');
  assert.doesNotMatch(s.get('#campaignStartDate').innerHTML,/2026-10-01/);
  s.get('#campaignStartDate').onchange({target:{value:'2026-09-29'}});
  s.snapshot.rows[0].identity.dateSort='2026-09-28';s.controller.render();
  assert.equal(s.get('#campaignStartDate').value,'');
  assert.match(s.get('#campaignStartDate').innerHTML,/2026-09-28/);
  assert.deepEqual(writes,[]);assert.deepEqual(s.calls,[]);
});

test('empty active date list disables date controls without hiding campaigns or inventing dates',()=>{
  const s=setup([row('Pausada','pausada',0),row('Sem data','ativa',0,{identity:{name:'Sem data',dateSort:null}})]);
  s.controller.render();
  for(const id of ['#campaignStartDate','#campaignPreviousDate','#campaignNextDate'])assert.equal(s.get(id).disabled,true);
  assert.equal(s.get('#campaignStartDate').innerHTML,'<option value="">Todas as datas</option>');
  assert.match(s.get('#totalsBody').innerHTML,/Sem data/);
});

test('overview date component reuses temporal styling and has labeled keyboard-accessible controls',async()=>{
  const template=await readFile(new URL('../src/overview/template.html',import.meta.url),'utf8'),
    css=await readFile(new URL('../src/month-navigation.css',import.meta.url),'utf8');
  assert.match(template,/role="group" aria-label="Navegar pelas datas de início/);
  assert.match(template,/id="campaignStartDate" class="hub-month-label hub-month-date-select" aria-label=/);
  for(const id of ['campaignPreviousDate','campaignNextDate'])assert.match(template,new RegExp('id="'+id+'" class="btn hub-month-arrow" type="button" aria-label='));
  assert.ok(template.indexOf('id="campaignStartDate"')<template.indexOf('id="search"'));
  assert.match(template,/id="campaignDateStatus"[^>]*role="status"/);
  assert.match(css,/hub-month-date-select:focus-visible\{outline:2px solid/);
  assert.match(css,/hub-month-date-select:disabled\{opacity:/);
});

test('campaign search filters table in all periods without changing KPIs, sorting or source data',()=>{
  const s=setup([row('Produto Alfa 01','ativa',10),row('Produto Beta 02','pausada',90)]),before=JSON.stringify(s.snapshot);
  s.controller.render();const kpis=s.get('#kpis').innerHTML;
  for(const period of ['#totalsConsolidated','#totalsD1','#totalsD0']){
    s.get('#search').value='  aLFA  ';s.get('#search').oninput();
    s.get(period).onclick();
    assert.match(s.get('#totalsBody').innerHTML,/Produto Alfa 01/);
    assert.doesNotMatch(s.get('#totalsBody').innerHTML,/Produto Beta 02/);
    assert.equal(s.get('#search').value,'  aLFA  ');
    assert.equal(s.get('#kpis').innerHTML,kpis);
  }
  s.get('#search').value='BETA';s.get('#search').oninput();
  assert.match(s.get('#totalsBody').innerHTML,/paused-row hidden/,'a busca não deve ignorar o filtro de situação');
  s.get('#campaignStatusFilter').onchange({target:{value:'paused'}});
  assert.match(s.get('#totalsBody').innerHTML,/<tr class="paused-row"/);
  s.get('#search').value='inexistente';s.get('#search').oninput();
  assert.match(s.get('#totalsBody').innerHTML,/Nenhuma campanha encontrada/);
  s.get('#search').value='';s.get('#search').oninput();
  assert.match(s.get('#totalsBody').innerHTML,/Produto Alfa 01/);
  assert.match(s.get('#totalsBody').innerHTML,/Produto Beta 02/);
  assert.equal(JSON.stringify(s.snapshot),before);assert.deepEqual(s.calls,[]);
});
test('campaign search matches exact MCC identity and display name without mutating rows',()=>{
  const rows=[row('Nome MCC completo 01','ativa',10,{identity:{name:'Apelido apresentado',dateLabel:'',dateSort:''}})];
  assert.equal(domain.searchRows(rows,'mcc completo').length,1);
  assert.equal(domain.searchRows(rows,'APELIDO').length,1);
  assert.equal(domain.searchRows(rows,'   ').length,1);
  assert.equal(domain.searchRows(rows,'não existe').length,0);
  assert.notEqual(domain.searchRows(rows,''),rows);
});
test('overview history preserves old navigation entries, native IDs, separate legacy summaries and KPI coverage',()=>{
  const s=setup([row('Ativa','ativa',10),row('Pausada','pausada',90)]);
  s.snapshot.historyEntries=[
    {id:'id-Pausada',name:'Pausada',source:'workbook'},
    {id:'legado',name:'Nome antigo',label:'Nome antigo · resumo Totais',source:'legacy'},
    {id:'outra',name:'Mesmo nome',source:'workbook'},
    {id:'id-Ativa',name:'Ativa',label:'Ativa · resumo Totais',source:'legacy'}
  ];
  const before=JSON.stringify(s.snapshot);s.controller.render();const kpis=s.get('#kpis').innerHTML;
  s.get('#campaignStatusFilter').onchange({target:{value:'history'}});
  const markup=s.get('#totalsBody').innerHTML;
  assert.equal((markup.match(/data-campaign="Pausada"/g)||[]).length,1,'não duplicar campanha operacional já acessível');
  assert.match(markup,/data-campaign="Nome antigo" data-source="legacy" data-campaign-id="legado"/);
  assert.match(markup,/data-campaign="Mesmo nome" data-source="workbook" data-campaign-id="outra"/);
  assert.match(markup,/Nome antigo · resumo Totais/);
  assert.match(markup,/Resumo Totais/);
  assert.equal(s.get('#kpis').innerHTML,kpis);
  const rows=domain.historyNavigationRows(s.snapshot.historyEntries,s.snapshot.rows);
  assert.equal(rows.length,3);assert.equal(rows[0].totals,null,'atalho histórico não inventa métricas MCC');
  assert.equal(domain.rowVisible(rows[0],'active','2026-09-30'),false);
  assert.equal(domain.rowVisible(rows[0],'history','2026-09-30'),true);
  assert.equal(domain.rowVisible(rows[0],'all','2026-09-30'),true);
  s.setList('#totalsBody tr',[{campaign:'Nome antigo',source:'legacy',campaignId:'legado'}]);
  s.controller.render();s.root.querySelectorAll('#totalsBody tr')[0].ondblclick();
  assert.deepEqual(s.calls,[['product','Nome antigo','legacy','legado']]);
  assert.equal(JSON.stringify(s.snapshot),before);
});
test('overview sorting keeps inputs, zero, missing-last and chronological/numeric identities',()=>{
  const rows=[row('Conta 10','ativa',0),row('Conta 2','ativa',50),row('Sem valor','pausada',null)],before=JSON.stringify(rows);
  assert.equal(domain.sortRows(rows,{sortKey:'current',sortDir:'desc'},c=>c?.value)[0].totals.investment,50);
  assert.equal(domain.sortRows(rows,{sortKey:'current',sortDir:'asc'},c=>c?.value).at(-1).totals.investment,null);
  assert.equal(domain.sortRows(rows,{sortKey:'campaign',sortDir:'asc'},c=>c?.value)[0].identity.name,'Conta 2');
  rows[0].identity.dateSort='2026-09-01';rows[1].identity.dateSort='2026-01-31';
  assert.equal(domain.sortRows(rows,{sortKey:'date',sortDir:'asc'},c=>c?.value)[0].identity.name,'Conta 2');
  rows[0].identity.dateSort=rows[1].identity.dateSort='2026-09-29';
  assert.equal(JSON.stringify(rows),before);
  const sorted=domain.sortRows([row('Lucro','ativa',0,{profit:20}),row('Prejuízo','ativa',0,{profit:-10})],{sortKey:'profit',sortDir:'asc'},c=>c?.value);
  assert.equal(sorted[0].profit,-10);
});
test('overview KPIs cover all rows in every period, filters affect only table',()=>{
  const s=setup([row('Ativa','ativa',10),row('Pausada','pausada',90)]),before=JSON.stringify(s.snapshot);
  for(const mode of ['consolidated','d1','d0']){
    s.state.totalsMode=mode;s.state.campaignStatusFilter='active';s.controller.render();
    const kpis=s.get('#kpis').innerHTML;
    assert.match(kpis,/Indicadores D0/);assert.match(kpis,/Indicadores D−1/);
    assert.match(kpis,/BRL 100.00/);assert.match(kpis,/BRL 0.00/);assert.doesNotMatch(kpis,/class="kpi-info"|kpi-info-icon|Cliques 1\/2/);
    assert.equal((kpis.match(/class="kpi overview-kpi/g)||[]).length,6,'os seis cartões devem manter a mesma composição');
    const manifestCard=kpis.match(/<section class="kpi overview-kpi overview-kpi-manifest"[\s\S]*?<\/section>/)?.[0],provisionalCard=kpis.match(/<section class="kpi overview-kpi overview-kpi-base"[\s\S]*?<\/section>/)?.[0];
    assert.match(manifestCard,/Manifesto MCC[\s\S]*kpi-value">10:25<\/strong>[\s\S]*Última captura[\s\S]*MCC E-com: 05\/10, 14:57[\s\S]*MCC Nutra: 05\/10, 15:40/);
    assert.doesNotMatch(manifestCard,/D−1|D0/,'datas dos períodos não ficam mais no cartão Manifesto MCC');
    assert.match(provisionalCard,/D−1[\s\S]*29\/09\/2026[\s\S]*D0[\s\S]*30\/09\/2026/,'datas D−1 e D0 ficam no cartão de Vendas provisórias');
    assert.doesNotMatch(provisionalCard,/MCC Ecom|MCC Nutra/,'horários individuais das MCCs ficam no cartão Manifesto MCC');
    assert.match(kpis,/Venda provisória[\s\S]*overview-info-icon/);
    assert.match(kpis,/overview-kpi-main-label">Investimento/);assert.match(kpis,/overview-kpi-detail-value">10/);
    assert.match(s.get('#totalsBody').innerHTML,/<tr class="paused-row hidden"/);
    assert.equal((s.get('#totalsHead').innerHTML.match(/<th /g)||[]).length,16);
    s.state.campaignStatusFilter='all';s.controller.render();assert.equal(s.get('#kpis').innerHTML,kpis);
  }
  assert.equal(JSON.stringify(s.snapshot),before);assert.deepEqual(s.calls,[]);
});
test('overview removes the campaign-count badge from the table header while keeping counts in the KPI',async()=>{
  const template=await readFile(new URL('../src/overview/template.html',import.meta.url),'utf8');
  const viewSource=await readFile(new URL('../src/overview/view.js',import.meta.url),'utf8');
  assert.doesNotMatch(template,/id="totalsCount"/);
  assert.doesNotMatch(viewSource,/totalsCount/);
  const s=setup([row('Ativa','ativa',10),row('Pausada','pausada',90)]);s.controller.render();
  assert.match(s.get('#kpis').innerHTML,/Ativas<\/span><strong class="overview-kpi-detail-value">1/);
  assert.match(s.get('#kpis').innerHTML,/Pausaram hoje<\/span><strong class="overview-kpi-detail-value">0/);
});
test('overview puts D−1/D0 dates with provisional sales and compact MCC timestamps in the manifest card',async()=>{
  const s=setup([]);s.controller.render();
  const html=s.get('#kpis').innerHTML,manifest=html.match(/<section class="kpi overview-kpi overview-kpi-manifest"[\s\S]*?<\/section>/)?.[0],provisional=html.match(/<section class="kpi overview-kpi overview-kpi-base"[\s\S]*?<\/section>/)?.[0];
  assert.match(manifest,/class="overview-kpi-mcc-updates" aria-label="Últimas atualizações das MCCs cadastradas"><span aria-label="MCC E-com: 05\/10, 14:57" title="Horário da última importação desta MCC\.">MCC E-com: 05\/10, 14:57<\/span><span aria-label="MCC Nutra: 05\/10, 15:40" title="Horário da última importação desta MCC\.">MCC Nutra: 05\/10, 15:40<\/span>/);
  assert.doesNotMatch(manifest,/MCC (?:Ecom|Nutra): [^<]*2026|MCC (?:Ecom|Nutra): [^<]*captura/,'linha visível não inclui ano nem o sufixo captura');
  assert.match(provisional,/overview-kpi-dates" aria-label="Datas D−1 e D0">[\s\S]*D−1[\s\S]*29\/09\/2026[\s\S]*D0[\s\S]*30\/09\/2026/);
  const css=await readFile(new URL('../src/overview/overview.css',import.meta.url),'utf8');
  const rule=css.match(/#totalsView \.overview-kpi-mcc-updates\{([^}]+)\}/)?.[1];
  assert.match(rule,/display:flex/);
  assert.match(rule,/flex-direction:row;flex-wrap:wrap;align-items:center;justify-content:center/);
  assert.match(rule,/white-space:normal/);
  assert.match(rule,/font-size:\.65rem/,'nomes cadastrados podem ocupar mais espaço e quebram linha no cartão');
  assert.match(css, /overview-kpi-mcc-updates span\{flex:0 1 auto;max-width:100%;overflow-wrap:anywhere;text-align:center;white-space:normal\}/);
  assert.match(css,/overview-kpi-mcc-updates span\+span::before\{[^}]*content:"·"/,'nomes continuam separados visualmente');
  assert.match(css,/grid-template-columns:repeat\(5,minmax\(0,1fr\)\) minmax\(235px,1fr\)/,'o cartão da base reserva espaço para exibir a linha sem cortar texto');
  s.snapshot.baseRecordCount=0;s.controller.render();
  assert.doesNotMatch(s.get('#kpis').innerHTML,/Base: 0 registros/);
  assert.deepEqual(s.calls,[]);
});
test('overview secondary KPI metrics stay grouped with compact spacing',async()=>{
  const css=await readFile(new URL('../src/overview/overview.css',import.meta.url),'utf8');
  assert.match(css,/#totalsView \.overview-kpi-details\{display:flex;align-items:baseline;justify-content:center;gap:10px/,'métricas secundárias devem ficar agrupadas no centro, sem ocupar colunas largas');
  assert.match(css,/#totalsView \.overview-kpi-detail\{display:flex;align-items:baseline;justify-content:flex-start;gap:4px/,'rótulo e valor devem ficar próximos dentro de cada métrica');
});
test('overview omits consolidated caption but retains daily period context',()=>{
  const s=setup([row('Campanha','ativa',0)]);s.controller.render();
  assert.equal(s.get('#totalsCaption').textContent,'','a descrição do histórico não deve aparecer no cabeçalho consolidado');
  s.get('#totalsD1').onclick();assert.match(s.get('#totalsCaption').textContent,/Retrato fechado de D−1 · 29\/09\/2026/);
  s.get('#totalsD0').onclick();assert.match(s.get('#totalsCaption').textContent,/Total do dia por campanha/);
});
test('overview puts D−1 investment and profit first and keeps D0 profit with campaign counts',()=>{
  const s=setup([row('Ativa','ativa',10,{d0Totals:{investment:10,commission:20}}),row('Pausada','pausada',5,{d0Totals:{investment:5,commission:0}})]);
  s.snapshot.pausedTodayCampaigns=['Pausada'];
  s.snapshot.d1Totals=[{investment:30,commission:50},{investment:20,commission:15}];
  const before=JSON.stringify(s.snapshot);
  for(const mode of ['consolidated','d1','d0']){
    s.state.totalsMode=mode;s.controller.render();
    const kpis=s.get('#kpis').innerHTML;
    const d1Position=kpis.indexOf('aria-label="Indicadores D−1"'),d1ProfitPosition=kpis.indexOf('kpi-d1-profit'),d0Position=kpis.indexOf('aria-label="Indicadores D0"'),d0ProfitPosition=kpis.indexOf('kpi-d0-profit');
    assert.ok(d1Position>=0&&d1ProfitPosition>d1Position&&d0Position>d1ProfitPosition&&d0ProfitPosition>d0Position,'a sequência deve ser investimento D−1, lucro D−1, investimento D0 e lucro D0');
    assert.match(kpis,/aria-label="Lucro de D−1 positivo: \+BRL 15\.00"/);
    assert.doesNotMatch(kpis,/class="kpi overview-kpi overview-kpi-active"/,'não duplica campanhas num cartão separado');
    const profit=kpis.match(/<section class="kpi overview-kpi overview-kpi-profit kpi-d0-profit[\s\S]*?<\/section>/)?.[0];
    assert.match(profit,/Lucro do dia[\s\S]*\+BRL 5\.00[\s\S]*overview-kpi-details[\s\S]*Ativas[\s\S]*overview-kpi-detail-value">1[\s\S]*Pausaram hoje[\s\S]*overview-kpi-detail-value">1/);
    assert.equal((kpis.match(/class="kpi overview-kpi/g)||[]).length,6);
    s.state.campaignStatusFilter='paused';s.controller.render();assert.equal(s.get('#kpis').innerHTML,kpis,'filtro da tabela não altera cartão combinado');
  }
  s.snapshot.activeCount=0;s.snapshot.pausedCount=0;s.snapshot.pausedTodayCampaigns=[];s.controller.render();
  assert.match(s.get('#kpis').innerHTML,/Ativas[\s\S]*overview-kpi-detail-value">0[\s\S]*Pausaram hoje[\s\S]*overview-kpi-detail-value">0/,'zeros continuam explícitos');
  s.snapshot.activeCount=1;s.snapshot.pausedCount=1;s.snapshot.pausedTodayCampaigns=['Pausada'];
  assert.equal(JSON.stringify(s.snapshot),before);assert.deepEqual(s.calls,[]);
});
test('D0 pause detail opens an escaped, read-only list for today',()=>{
  const s=setup([]);
  s.snapshot.pausedTodayCampaigns=['Campanha Alfa','<img src=x onerror=alert(1)>'];
  s.snapshot.pausedTodayDate='2026-09-30';s.controller.render();
  assert.match(s.get('#kpis').innerHTML,/Pausaram hoje<\/span><strong class="overview-kpi-detail-value">2/);
  s.get('#overviewPausedToday').onclick({preventDefault(){},stopPropagation(){}});
  assert.equal(s.get('#pausedTodayDialog').open,true);
  assert.equal(s.get('#pausedTodaySummary').textContent,'2 campanha(s) com pausa registrada em 30/09/2026.');
  assert.match(s.get('#pausedTodayList').innerHTML,/Campanha Alfa/);
  assert.match(s.get('#pausedTodayList').innerHTML,/&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.doesNotMatch(s.get('#pausedTodayList').innerHTML,/<img/);
  s.get('#pausedTodayClose').onclick();assert.equal(s.get('#pausedTodayDialog').open,false);
  s.snapshot.pausedTodayCampaigns=[];s.controller.render();s.get('#overviewPausedToday').onclick({preventDefault(){},stopPropagation(){}});
  assert.equal(s.get('#pausedTodaySummary').textContent,'Nenhuma campanha pausou hoje.');
  assert.equal(s.get('#pausedTodayList').hidden,true);
  assert.equal(s.get('#pausedTodayList').innerHTML,'');
});
test('D−1 profit uses observed metrics, colors by sign and preserves missing versus zero',()=>{
  const s=setup([]);
  s.snapshot.d1Totals=[{investment:125.25,commission:100},{investment:20,commission:50},{investment:10,commission:null}];
  s.controller.render();let profit=s.get('#kpis').innerHTML.match(/<section class="kpi overview-kpi overview-kpi-profit kpi-group-d1 kpi-d1-profit[\s\S]*?<\/section>/)?.[0];
  assert.match(profit,/<strong class="kpi-value positive">\+BRL 4\.75<\/strong>/);
  assert.match(profit,/Lucro de D−1 = comissão observada − investimento observado[\s\S]*Cobertura: 2\/3 campanhas/);
  assert.match(profit,/overview-kpi-context">D−1/);
  s.snapshot.d1Totals=[{investment:10,commission:0}];s.controller.render();profit=s.get('#kpis').innerHTML.match(/<section class="kpi overview-kpi overview-kpi-profit kpi-group-d1 kpi-d1-profit[\s\S]*?<\/section>/)?.[0];
  assert.match(profit,/<strong class="kpi-value negative">BRL -10\.00<\/strong>/);
  s.snapshot.d1Totals=[{investment:0,commission:0}];s.controller.render();profit=s.get('#kpis').innerHTML.match(/<section class="kpi overview-kpi overview-kpi-profit kpi-group-d1 kpi-d1-profit[\s\S]*?<\/section>/)?.[0];
  assert.match(profit,/<strong class="kpi-value ">BRL 0\.00<\/strong>/,'zero observado continua sendo lucro zero, sem cor de positivo/negativo');
  s.snapshot.d1Totals=[{investment:10,commission:null}];s.controller.render();profit=s.get('#kpis').innerHTML.match(/<section class="kpi overview-kpi overview-kpi-profit kpi-group-d1 kpi-d1-profit[\s\S]*?<\/section>/)?.[0];
  assert.match(profit,/<strong class="kpi-value ">—<\/strong>/,'comissão ausente não vira lucro negativo ou zero');
});
test('overview keeps a permanent information icon and distinguishes fractional sales awaiting real value',()=>{
  const s=setup([row('Campanha','ativa',0)]);
  s.controller.render();let kpis=s.get('#kpis').innerHTML;
  assert.match(kpis,/class="kpi-label">Venda provisória,?<\/span>[\s\S]*<strong class="kpi-value">1<\/strong>[\s\S]*pendente de confirmação/);
  assert.match(kpis,/overview-info-icon[^>]+aria-label="Informações sobre vendas provisórias e fracionárias"/);
  assert.match(kpis,/class="dot warn overview-kpi-pending-dot"/,'pendências devem manter o ponto âmbar');
  s.snapshot.pendingSaleCount=3;s.controller.render();kpis=s.get('#kpis').innerHTML;
  assert.match(kpis,/class="kpi-label">Vendas provisórias,?<\/span>[\s\S]*<strong class="kpi-value">3<\/strong>[\s\S]*pendentes de confirmação/);
  s.snapshot.pendingSaleCount=1;s.snapshot.fractionalSaleCount=1;s.controller.render();kpis=s.get('#kpis').innerHTML;
  assert.match(kpis,/class="kpi-label">Venda fracionária,?<\/span>[\s\S]*<strong class="kpi-value">2<\/strong>[\s\S]*1 com valor real a confirmar · 1 pendente\(s\) de MCC/);
  assert.match(kpis,/Clique no link para informar e confirmar o valor real/,'o cartão explica o novo fluxo de confirmação');
  assert.match(kpis,/class="overview-kpi-main-label overview-kpi-fractional-link" href="#" aria-haspopup="dialog"/,'o valor pendente vira um link acessível');
  s.snapshot.pendingSaleCount=0;s.snapshot.fractionalSaleCount=1;s.controller.render();kpis=s.get('#kpis').innerHTML;
  assert.match(kpis,/class="kpi-label">Venda fracionária,?<\/span>[\s\S]*<strong class="kpi-value">1<\/strong>[\s\S]*1 com valor real a confirmar/);
  s.snapshot.fractionalSaleCount=0;s.controller.render();kpis=s.get('#kpis').innerHTML;
  assert.match(kpis,/class="kpi-label">Vendas provisórias,?<\/span>[\s\S]*<strong class="kpi-value">0<\/strong>/);assert.match(kpis,/class="dot overview-kpi-pending-dot"/,'sem pendências o ponto deve ficar verde');assert.match(kpis,/overview-info-icon/);
  s.snapshot.baseRecordCount=null;s.snapshot.baseUpdatedLabel='';s.snapshot.mccImportUpdates=[];s.controller.render();kpis=s.get('#kpis').innerHTML;
  assert.match(kpis,/Nenhuma MCC cadastrada/);
  assert.doesNotMatch(kpis,/Histórico não carregado|Atualização indisponível/);
});
test('fractional value link opens a compact per-product confirmation dialog and submits only the selected row',async()=>{
  const s=setup([row('Campanha','ativa',0)]),item={confirmationKey:'campaign|2026-09-30|d1|0.98000000|observed|75.00',campaignId:'campaign',date:'2026-09-30',period:'d1',conversions:.98,productName:'Produto fracionário',currentValueBrl:75,saleId:null};
  s.snapshot.fractionalSaleCount=1;s.snapshot.fractionalValuePendingItems=[item];
  s.setList('.overview-kpi-fractional-link',[{}]);
  s.setList('.overview-fractional-value-input',[{confirmationKey:item.confirmationKey}]);s.root.querySelectorAll('.overview-fractional-value-input')[0].value='240,00';s.setList('.overview-fractional-confirm-button',[{confirmationKey:item.confirmationKey}]);s.setList('.overview-fractional-row-error',[{fractionalRowError:item.confirmationKey}]);
  const link=s.root.querySelectorAll('.overview-kpi-fractional-link')[0],button=s.root.querySelectorAll('.overview-fractional-confirm-button')[0];
  s.controller.render();link.onclick({preventDefault(){},stopPropagation(){}});
  assert.equal(s.get('#fractionalValueDialog').open,true);
  const list=s.get('#fractionalValueList').innerHTML;
  assert.match(list,/Produto fracionário/);assert.match(list,/Atual \(MCC\)[\s\S]*BRL 75\.00/);assert.match(list,/Novo valor \(R\$\)/);assert.match(list,/Confirmar/);
  await button.onclick({preventDefault(){}});
  assert.deepEqual(s.calls,[['fractional',item.confirmationKey,240]]);
});
test('overview daily profit follows D0, marks polarity and exposes observed coverage',()=>{
  const s=setup([
    row('Lucro','ativa',10,{d0Totals:{investment:10,commission:25},d0ProfitTotals:{investment:10,commission:45}}),
    row('Prejuízo','pausada',80,{d0Totals:{investment:80,commission:5},d0ProfitTotals:{investment:80,commission:5}}),
    row('Comissão ausente','ativa',20,{d0Totals:{investment:20,commission:null},d0ProfitTotals:{investment:20,commission:null}})
  ]);
  s.controller.render();const kpis=s.get('#kpis').innerHTML,d0Position=kpis.indexOf('aria-label="Indicadores D0"'),profitPosition=kpis.indexOf('kpi-d0-profit');
  assert.ok(d0Position>=0&&profitPosition>d0Position,'quadro de lucro deve aparecer ao lado e após o grupo D0');
  assert.match(kpis,/<span class="kpi-label">Lucro do dia<\/span>[\s\S]*?<strong class="kpi-value negative">BRL -40\.00<\/strong>/);
  assert.match(kpis,/Resultado negativo\. Cobertura: 2\/3 campanhas com investimento e comissão\/ajuste disponíveis\./);
  const positive=setup([row('Lucro positivo','ativa',10,{d0Totals:{investment:10,commission:25}})]);positive.controller.render();
  assert.match(positive.get('#kpis').innerHTML,/<strong class="kpi-value positive">\+BRL 15\.00<\/strong>/);
  const missing=setup([row('Sem comissão','ativa',10,{d0Totals:{investment:10,commission:null}})]);missing.controller.render();
  assert.match(missing.get('#kpis').innerHTML,/<span class="kpi-label">Lucro do dia<\/span>[\s\S]*?<strong class="kpi-value ">—<\/strong>/);
});
test('overview D0 total includes same-day retained campaigns without a partial label',()=>{
  const active=row('Ativa','ativa',10,{d0Totals:{investment:10,impressions:10,clicks:2}});
  active.c.metricas_D_zero={presente:true};active.c.captura_D_zero_escopo='active_only';active.c.captura_D_zero_completa=false;
  const paused=row('Pausada','pausada',20,{d0Totals:{investment:20,impressions:20,clicks:4}});
  paused.c.metricas_D_zero={presente:false,retida_no_dia:true};paused.c.captura_D_zero_escopo='active_only';paused.c.captura_D_zero_completa=false;
  const s=setup([active,paused]);s.controller.render();
  let kpis=s.get('#kpis').innerHTML;
  assert.doesNotMatch(kpis,/parcial|captura “Todas as campanhas”/i);
  assert.match(kpis,/BRL 30\.00/,'investimento D0 inclui ativa e ausente retida mesmo com o filtro da tabela em ativas');
  assert.match(kpis,/overview-kpi-detail-value">30/,'impressões e cliques dos registros retidos somam no cartão D0');
  active.c.captura_D_zero_completa=true;paused.c.captura_D_zero_completa=true;s.controller.render();kpis=s.get('#kpis').innerHTML;
  assert.doesNotMatch(kpis,/parcial|últimos valores D0 conhecidos/i,'a cobertura técnica não altera o rótulo visual do total');
});
test('overview D0 indicators exclude stale rows absent from the latest MCC capture',()=>{
  const captured=row('Capturada','ativa',20,{d0Totals:{investment:20,impressions:50,clicks:5,commission:30},d0ProfitTotals:{investment:20,commission:30}});
  const stale=row('Ausente da captura','pausada',113,{d0Totals:{investment:113,impressions:113,clicks:10,commission:85},d0ProfitTotals:{investment:113,commission:85}});
  stale.c.metricas_D_zero={presente:false};
  const s=setup([captured,stale]);s.controller.render();const kpis=s.get('#kpis').innerHTML;
  const d0Kpis=kpis.slice(kpis.indexOf('aria-label="Indicadores D0"'),kpis.indexOf('kpi-d0-profit'));
  assert.match(d0Kpis,/BRL 20\.00[\s\S]*Impressões[\s\S]*50[\s\S]*Cliques[\s\S]*5/);
  assert.doesNotMatch(d0Kpis,/class="kpi-info"|kpi-info-icon|Cliques 1\/1/);
  assert.match(kpis,/Resultado positivo\. Cobertura: 1\/1 campanhas com investimento e comissão\/ajuste disponíveis\./);
  assert.doesNotMatch(d0Kpis,/BRL 133\.00|Cliques 1\/2/);
});
test('overview alerts coexist, user text is escaped and absent metrics never become zero',()=>{
  const s=setup([row('<Oferta>','ativa',null,{rejected:true,policyLimitation:'Restrição "política"',adjustment:{manualSales:2},numberReuse:{group:'1'},profit:-30})]);
  s.controller.render();
  const html=s.get('#totalsBody').innerHTML;
  assert.match(html,/Ativa · Reprovada · Renumerar/);assert.match(html,/2 vendas provisórias/);assert.match(html,/Limitada pela política/);
  assert.match(html,/policy-limited-row/);assert.match(html,/&lt;Oferta&gt;/);assert.match(html,/&quot;política&quot;/);
  assert.doesNotMatch(html,/<Oferta>/);assert.match(html,/<td data-column="current" class="num">—<\/td>/);assert.match(html,/num negative">BRL -30.00/);
});
test('overview D0 button resets to impressions descending, including when that column is hidden',()=>{
  const rows=[
    row('Menor','ativa',10,{totals:{investment:10,impressions:2,clicks:0,conversions:0}}),
    row('Maior','ativa',10,{totals:{investment:10,impressions:25,clicks:0,conversions:0}})
  ];
  const s=setup(rows);s.state.sortKey='profit';s.state.sortDir='asc';s.controller.render();
  s.get('#totalsD0').onclick();
  assert.equal(s.state.totalsMode,'d0');assert.equal(s.state.sortKey,'imp');assert.equal(s.state.sortDir,'desc');
  assert.match(s.get('#totalsHead').innerHTML,/data-sort="imp"[^>]*>Impressões D zero<span class="sort-arrow">↓<\/span>/);
  const ordered=s.get('#totalsBody').innerHTML;
  assert.ok(ordered.indexOf('data-campaign="Maior"')<ordered.indexOf('data-campaign="Menor"'));

  const values=new Map([['hub:overview:visible-columns:v2',JSON.stringify(['campaign'])]]),preferences={getItem:key=>values.get(key)};
  const hidden=setup(rows,preferences);hidden.state.sortKey='profit';hidden.controller.render();hidden.get('#totalsD0').onclick();
  assert.equal(hidden.state.sortKey,'imp');assert.doesNotMatch(hidden.get('#totalsHead').innerHTML,/data-column="imp"/);
  const hiddenOrder=hidden.get('#totalsBody').innerHTML;
  assert.ok(hiddenOrder.indexOf('data-campaign="Maior"')<hiddenOrder.indexOf('data-campaign="Menor"'));
});
test('overview remembers explicit sort and direction across remounts without writing on render',()=>{
  const values=new Map(),writes=[],preferences={getItem:key=>values.get(key),setItem:(key,value)=>{writes.push(key);values.set(key,value)}};
  const rows=[row('Menor','ativa',10,{profit:-1}),row('Maior','ativa',20,{profit:5})],s=setup(rows,preferences);
  s.setList('.sort-btn',[{sort:'profit'}]);s.controller.render();assert.equal(writes.length,0);
  s.root.querySelectorAll('.sort-btn')[0].onclick();
  assert.deepEqual(JSON.parse(values.get('hub:overview:sort:v1')),{key:'profit',direction:'asc'});assert.equal(writes.length,1);

  const remounted=setup(rows,preferences);assert.equal(remounted.state.sortKey,'profit');assert.equal(remounted.state.sortDir,'asc');
  remounted.controller.render();assert.match(remounted.get('#totalsHead').innerHTML,/class="sort-btn num active" data-sort="profit"[^>]*>[\s\S]*?sort-arrow">↑<\/span>/);
  assert.equal(writes.length,1,'remontar/renderizar não regrava a preferência');
  remounted.get('#totalsD0').onclick();
  assert.deepEqual(JSON.parse(values.get('hub:overview:sort:v1')),{key:'imp',direction:'desc'});assert.equal(writes.length,2);
  const d0Remounted=setup(rows,preferences);assert.equal(d0Remounted.state.sortKey,'imp');assert.equal(d0Remounted.state.sortDir,'desc');

  const unavailable=setup(rows,{getItem:()=>null,setItem(){throw Error('blocked')}});unavailable.setList('.sort-btn',[{sort:'profit'}]);
  unavailable.controller.render();assert.doesNotThrow(()=>unavailable.root.querySelectorAll('.sort-btn')[0].onclick());assert.equal(unavailable.state.sortKey,'profit');
});
test('overview ROI dialog synchronizes budget and percentage; saves only after explicit confirmation',()=>{
  const s=setup([row('Oferta exata','ativa',10)]);s.setList('.sort-btn',[{sort:'campaign'}]);
  s.setList('#totalsBody tr',[{campaign:'Oferta exata',source:'manifest',campaignId:'stable-id'}]);
  s.setList('.test-budget-roi-link',[{campaignId:'stable-id',currentRoi:'20',currentLimit:'318.75',totalRevenue:'382.5'}]);
  s.controller.render();assert.deepEqual(s.calls,[]);
  s.root.querySelectorAll('.sort-btn')[0].onclick();assert.equal(s.state.sortKey,'campaign');assert.equal(s.state.sortDir,'asc');
  s.root.querySelectorAll('.sort-btn')[0].onclick();assert.equal(s.state.sortDir,'desc');
  s.get('#campaignStatusFilter').onchange({target:{value:'paused'}});assert.equal(s.state.campaignStatusFilter,'paused');
  s.get('#totalsD1').onclick();assert.equal(s.state.totalsMode,'d1');assert.match(s.get('#totalsCaption').textContent,/29\/09\/2026/);
  s.get('#totalsD0').onclick();assert.equal(s.state.totalsMode,'d0');
  s.get('#totalsConsolidated').onclick();assert.equal(s.state.totalsMode,'consolidated');
  s.root.querySelectorAll('#totalsBody tr')[0].ondblclick();
  let prevented=0,stopped=0;s.root.querySelectorAll('.test-budget-roi-link')[0].onclick({preventDefault(){prevented++},stopPropagation(){stopped++}});
  assert.deepEqual(s.calls,[['product','Oferta exata','manifest','stable-id']]);
  assert.equal(s.get('#minimumRoiDialog').open,true,'o link abre o diálogo');
  assert.equal(s.get('#minimumRoiLimit').value,'318,75');assert.equal(s.get('#minimumRoiPercent').value,'20');
  s.get('#minimumRoiPercent').value='-3';s.get('#minimumRoiPercent').oninput();
  assert.equal(s.get('#minimumRoiLimit').value,'394,33','alterar ROI recalcula o limite máximo');
  s.get('#minimumRoiLimit').value='510,00';s.get('#minimumRoiLimit').oninput();
  assert.equal(s.get('#minimumRoiPercent').value,'-25','alterar limite calcula ROI negativo');
  let submitted=0;s.get('#minimumRoiForm').onsubmit({preventDefault(){submitted++}});
  assert.deepEqual(s.calls,[['product','Oferta exata','manifest','stable-id'],['roi','stable-id',-25]]);
  assert.equal(s.get('#minimumRoiDialog').open,false,'OK fecha o diálogo depois da confirmação');assert.equal(submitted,1);
  assert.equal(prevented,1);assert.equal(stopped,1);
});
test('overview recent-paused filter retains inclusive seven-day boundary and excludes unknown date',()=>{
  const paused=date=>({c:{_status:'pausada'},pausedAt:date});
  assert.equal(domain.rowVisible(paused('2026-09-24'),'paused7','2026-09-30'),true);
  assert.equal(domain.rowVisible(paused('2026-09-23'),'paused7','2026-09-30'),false);
  assert.equal(domain.rowVisible(paused(''),'paused7','2026-09-30'),false);
  assert.equal(domain.rowVisible({c:{_status:'ativa'}},'paused7','2026-09-30'),false);
  assert.equal(domain.rowVisible(paused(''),'all','2026-09-30'),true);
});
test('overview sale ROI photographs stay independent of period, sort numerically and keep unavailable last',()=>{
  const rows=[row('First','ativa',100,{saleHistory:[{snapshot:{roi_percent:0,sale_date:'2026-09-30',investment_brl:100,revenue_brl:100}},{snapshot:{roi_percent:50}}]}),row('Missing','ativa',50),row('Loss','ativa',10,{saleHistory:[{snapshot:{roi_percent:-50}}]})],s=setup(rows);
  for(const mode of ['consolidated','d1','d0']){s.state.totalsMode=mode;s.controller.render();assert.match(s.get('#totalsHead').innerHTML,/ROI 1ª venda/);assert.match(s.get('#totalsHead').innerHTML,/ROI 2ª venda/);assert.doesNotMatch(s.get('#totalsHead').innerHTML,/ROI na [12]ª venda/);assert.match(s.get('#totalsBody').innerHTML,/data-column="saleRoiFirst" class="num "[^>]*>0%/);assert.match(s.get('#totalsBody').innerHTML,/data-column="saleRoiSecond" class="num positive"[^>]*>50%/)}
  for(const sortDir of ['asc','desc'])assert.equal(domain.sortRows(rows,{sortKey:'saleRoiFirst',sortDir},()=>null).at(-1).identity.name,'Missing');
});
test('column resizing saves once on release, survives periods, filters, hidden columns and remount without touching data',()=>{
  const values=new Map(),writes=[],preferences={getItem:key=>values.get(key),setItem:(key,value)=>{writes.push(key);values.set(key,value)},removeItem:key=>values.delete(key)},s=setup([row('Oferta','ativa',10)],preferences),before=JSON.stringify(s.snapshot);
  s.setList('.overview-column-resizer',[{resizeColumn:'campaign'}]);s.setList('#totalsHead th[data-column]',[{column:'campaign'},{column:'current'}]);
  s.root.classList=s.get('#rootClassFixture').classList;
  const handle=s.root.querySelectorAll('.overview-column-resizer')[0],cells=s.root.querySelectorAll('#totalsHead th[data-column]');
  let captured=null;handle.setPointerCapture=id=>captured=id;handle.hasPointerCapture=id=>captured===id;handle.releasePointerCapture=()=>captured=null;
  cells[0].getBoundingClientRect=()=>({width:350});cells[1].getBoundingClientRect=()=>({width:110});
  const event=x=>({button:0,pointerId:1,clientX:x,preventDefault(){},stopPropagation(){}});
  s.controller.render();assert.equal(writes.length,0);
  const sort=s.state.sortKey,direction=s.state.sortDir;
  handle.onpointerdown(event(100));handle.onpointermove(event(180));
  assert.equal(cells[0].getAttribute('style'),'width:430px');assert.equal(cells[1].getAttribute('style'),'width:110px');assert.equal(writes.length,0);
  handle.onpointerup(event(180));assert.equal(captured,null);assert.equal(writes.length,1);
  assert.equal(JSON.parse(values.get('hub:overview:column-widths:v1')).campaign,430);
  handle.onclick(event(180));assert.equal(s.state.sortKey,sort);assert.equal(s.state.sortDir,direction);
  s.get('#totalsD1').onclick();s.get('#totalsD0').onclick();s.get('#totalsConsolidated').onclick();s.get('#campaignStatusFilter').onchange({target:{value:'all'}});
  assert.match(s.get('#totalsHead').innerHTML,/data-column="campaign" style="width:430px"/);
  s.setList('[data-column-choice]',[{columnChoice:'current'}]);s.controller.render();const choice=s.root.querySelectorAll('[data-column-choice]')[0];choice.checked=false;choice.onchange();choice.checked=true;choice.onchange();
  assert.match(s.get('#totalsHead').innerHTML,/data-column="current" style="width:110px"/);
  s.get('#overviewColumnsReset').onclick();assert.equal(JSON.parse(values.get('hub:overview:column-widths:v1')).campaign,430,'restaurar visibilidade não restaura larguras');
  const next=setup([],preferences);next.controller.render();assert.match(next.get('#totalsHead').innerHTML,/data-column="campaign" style="width:430px"/);
  assert.equal(JSON.stringify(s.snapshot),before);assert.deepEqual(s.calls,[]);
});

test('column resizing handles cancellation, clamps widths, supports keyboard and degrades safely when storage is blocked',()=>{
  const values=new Map([['hub:overview:column-widths:v1',JSON.stringify({campaign:400,date:1,current:99999,roi:'bad',alien:999})]]),writes=[];
  const preferences={getItem:key=>values.get(key),setItem:(key,value)=>{writes.push(key);values.set(key,value)}};
  const s=setup([],preferences);s.setList('.overview-column-resizer',[{resizeColumn:'campaign'}]);const handle=s.root.querySelectorAll('.overview-column-resizer')[0];
  s.root.classList=s.get('#rootClassFixture').classList;
  let captured=null;handle.setPointerCapture=id=>captured=id;handle.hasPointerCapture=id=>captured===id;handle.releasePointerCapture=()=>captured=null;
  const event=x=>({button:0,pointerId:1,clientX:x,preventDefault(){},stopPropagation(){}});
  s.controller.render();assert.match(s.get('#totalsHead').innerHTML,/data-column="date" style="width:52px"/);assert.match(s.get('#totalsHead').innerHTML,/data-column="current" style="width:1200px"/);
  handle.onpointerdown(event(100));handle.onpointermove(event(-900));assert.equal(handle.getAttribute('aria-valuenow'),'160');handle.onpointercancel();assert.equal(handle.getAttribute('aria-valuenow'),'400');assert.equal(writes.length,0);
  handle.onpointerdown(event(100));handle.onpointermove(event(130));s.controller.render();assert.equal(handle.getAttribute('aria-valuenow'),'400');assert.equal(writes.length,0,'rerender cancels a gesture safely');
  handle.onpointerdown(event(100));handle.onpointerup(event(100));assert.equal(writes.length,0,'a click without movement never writes');
  handle.onkeydown({...event(),key:'ArrowRight'});assert.equal(handle.getAttribute('aria-valuenow'),'410');assert.equal(writes.length,1);
  handle.onpointerdown(event(100));handle.onpointermove(event(10000));handle.onpointerup(event(10000));assert.equal(handle.getAttribute('aria-valuenow'),'1200');
  const broken=setup([],{getItem:()=>'{invalid',setItem(){throw Error('blocked')}});broken.setList('.overview-column-resizer',[{resizeColumn:'campaign'}]);broken.controller.render();broken.root.querySelectorAll('.overview-column-resizer')[0].onkeydown({...event(),key:'ArrowLeft'});
  assert.match(broken.get('#overviewWidthsMessage').textContent,/nesta sessão/);broken.controller.render();assert.match(broken.get('#totalsHead').innerHTML,/data-column="campaign" style="width:320px"/);
  assert.deepEqual(broken.calls,[]);
});

test('column choices persist locally, keep campaign identifiable and maintain visible sort across periods and remount',()=>{
  const values=new Map(),preferences={getItem:key=>values.get(key),setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)},s=setup([row('Oferta','ativa',10)],preferences);
  s.setList('[data-column-choice]',[{columnChoice:'current'},{columnChoice:'saleRoiSecond'}]);s.controller.render();
  for(const input of s.root.querySelectorAll('[data-column-choice]')){input.checked=false;input.onchange()}
  assert.equal(s.state.sortKey,'campaign');assert.doesNotMatch(s.get('#totalsHead').innerHTML,/data-column="current"|data-column="saleRoiSecond"/);
  assert.match(s.get('#totalsBody').innerHTML,/data-column="campaign"[^>]*title="Oferta"/);assert.match(s.get('#totalsBody').innerHTML,/data-column="saleRoiFirst"/);
  s.get('#totalsD0').onclick();assert.doesNotMatch(s.get('#totalsHead').innerHTML,/data-column="current"/);
  const next=setup([row('Oferta','ativa',10)],preferences);next.controller.render();assert.doesNotMatch(next.get('#totalsHead').innerHTML,/data-column="current"/);
  next.get('#overviewColumnsReset').onclick();assert.match(next.get('#totalsHead').innerHTML,/data-column="current"/);assert.equal(values.has('hub:overview:visible-columns:v2'),false);assert.equal(values.has('hub:overview:visible-columns:v3'),false);assert.deepEqual(JSON.parse(values.get('hub:overview:sort:v1')),{key:'imp',direction:'desc'});
  const broken=setup([], {getItem:()=>'{invalid',setItem(){throw Error('blocked')}});broken.controller.render();assert.equal((broken.get('#totalsHead').innerHTML.match(/<th /g)||[]).length,16);
});

test('MCC column renders escaped catalog label, participates in columns and preserves legacy preferences',()=>{
  const values=new Map([['hub:overview:visible-columns:v1',JSON.stringify(['campaign','account','limit'])]]),preferences={getItem:key=>values.get(key),setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)},s=setup([row('Oferta','ativa',10,{mcc:'MCC <e-com>'})],preferences);
  s.setList('[data-column-choice]',[{columnChoice:'mcc'}]);
  s.controller.render();
  assert.match(s.get('#totalsHead').innerHTML,/data-column="mcc"/);
  assert.match(s.get('#totalsBody').innerHTML,/data-column="mcc"[^>]*title="MCC &lt;e-com&gt;">MCC &lt;e-com&gt;/);
  assert.doesNotMatch(s.get('#totalsHead').innerHTML,/data-column="current"/,'colunas anteriormente ocultadas continuam ocultas');
  assert.equal(values.has('hub:overview:visible-columns:v3'),false,'a leitura da preferência antiga não grava nem migra automaticamente');
  const mccOption=s.root.querySelectorAll('[data-column-choice]').find(input=>input.dataset.columnChoice==='mcc');mccOption.checked=false;mccOption.onchange();
  assert.deepEqual(JSON.parse(values.get('hub:overview:visible-columns:v3')),['campaign','account','limit']);
  assert.doesNotMatch(s.get('#totalsHead').innerHTML,/data-column="mcc"/);
  const next=setup([row('Oferta','ativa',10,{mcc:'MCC e-com'})],preferences);next.controller.render();
  assert.doesNotMatch(next.get('#totalsHead').innerHTML,/data-column="mcc"/,'a preferência nova permite manter a MCC oculta após reabrir');
  next.get('#overviewColumnsReset').onclick();assert.equal(values.has('hub:overview:visible-columns:v1'),false);assert.equal(values.has('hub:overview:visible-columns:v2'),false);assert.equal(values.has('hub:overview:visible-columns:v3'),false);
  next.controller.render();assert.match(next.get('#totalsHead').innerHTML,/data-column="mcc"/,'restaurar padrão exibe a coluna MCC');
});

test('ocultação individual de campanhas continua ausente',()=>{
  const s=setup([row('Campanha duplicada','ativa',10)]);s.controller.render();
  assert.doesNotMatch(s.get('#totalsHead').innerHTML,/data-column="ignore"/);
  assert.doesNotMatch(s.get('#totalsBody').innerHTML,/overview-ignore-action|data-ignore-campaign/);
  assert.doesNotMatch(overviewTemplate,/ignoredCampaignsDialog|ignoredCampaignsButton|Campanhas ignoradas/);
  assert.equal(domain.totalsColumns('consolidated').some(([key])=>key==='ignore'),false);
});
