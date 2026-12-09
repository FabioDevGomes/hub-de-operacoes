import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const source=await readFile(new URL('../src/overview/view.js',import.meta.url),'utf8');
const start=source.indexOf('    function comparisonPauseConfirmationMarkup('),end=source.indexOf('    const confirmAutoPauseProductGroupForServerCancel=',start);
assert.ok(start>=0&&end>start);
const ctx=vm.createContext({fmtNum:value=>String(value),esc:value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')});
vm.runInContext(source.slice(start,end)+'globalThis.markup=comparisonPauseConfirmationMarkup;',ctx);
test('referência mostra impressões D0 da captura e distingue zero de ausência',()=>{
  ctx.dateLabel=date=>date.split('-').reverse().join('/');
  const html=ctx.markup({referenceCampaign:'Referência',referenceImpressions:26,referenceDailyImpressions:0,referenceDailyDate:'2026-12-02'});
  assert.match(html,/Impressões D0 \(02\/12\/2026\): 0/);
  assert.ok(html.indexOf('Impressões D0')>html.indexOf('Campanha de referência'));
  assert.match(ctx.markup({referenceCampaign:'Referência'}),/Impressões D0: indisponíveis/);
});
test('compara métricas e critérios sem transformar ausência em zero',()=>{
  const html=ctx.markup({campaignName:'<candidata>',referenceCampaign:'Referência',competitorImpressions:5,referenceImpressions:11,referenceClicks:1,minimumCompetitorImpressions:4,linked:true});
  assert.match(html,/&lt;candidata&gt;/);assert.match(html,/Referência/);assert.match(html,/<b>5<\/b> impressões/);assert.match(html,/<b>—<\/b> cliques/);assert.match(html,/Mínimo da concorrente: 4/);
});

test('mostra apenas na candidata o histórico diário de impressões',()=>{
  ctx.actions={getAutoPauseDailyImpressions:()=>[{date:'2026-11-20',impressions:3},{date:'2026-11-22',impressions:7}]};
  ctx.dateLabel=date=>date.split('-').reverse().join('/');
  const html=ctx.markup({campaignName:'Candidata',referenceCampaign:'Referência',competitorImpressions:10,competitorClicks:0});
  assert.match(html,/pause-comparison-daily[^>]*>20\/11\/2026: 3\n22\/11\/2026: 7/);
  assert.ok(html.indexOf('pause-comparison-daily') < html.indexOf('Campanha de referência'));
});

test('mostra até três dias recentes com impressões da referência, em ordem decrescente',()=>{
  ctx.dateLabel=date=>date.split('-').reverse().join('/');
  ctx.actions={getAutoPauseDailyImpressions:item=>item.campaignName==='Referência'?[{date:'2026-11-20',impressions:1},{date:'2026-11-21',impressions:2},{date:'2026-11-22',impressions:3},{date:'2026-11-23',impressions:4}]:[]};
  const html=ctx.markup({campaignName:'Candidata',referenceCampaign:'Referência'});
  assert.match(html,/Últimas impressões:\n23\/11\/2026: 4\n22\/11\/2026: 3\n21\/11\/2026: 2/);
  assert.doesNotMatch(html,/20\/11\/2026: 1/);
});

test('mostra a última variação observada na referência sem presumir horário exato',()=>{
  const capture=(at,impressions,clicks)=>({periodType:'D0',completedAtUtc:at,accounts:[{managerCustomerId:'1',customerId:'2',date:'2026-11-30',queryComplete:true,campaigns:[{campaignId:'42',campaignName:'Referência',metricsAvailable:true,impressions,clicks}]}]});
  ctx.presentationSnapshot={apiCaptureSnapshots:[capture('2026-11-30T12:00:00Z',1,0),capture('2026-11-30T13:00:00Z',2,1),capture('2026-11-30T14:00:00Z',2,1)]};
  const html=ctx.markup({campaignName:'Candidata',referenceCampaign:'Referência',referenceCampaignId:'42'});
  assert.match(html,/Última variação de impressões observada: 30\/11\/2026, 10:00/);
  assert.match(html,/Última variação de cliques observada: 30\/11\/2026, 10:00/);
  assert.match(html,/Horários das capturas; o horário exato não é informado/);
  ctx.presentationSnapshot={apiCaptureSnapshots:[capture('2026-11-30T13:00:00Z',2,1)]};
  assert.match(ctx.markup({referenceCampaign:'Referência',referenceCampaignId:'42'}),/impressões observada: indisponível/);
  delete ctx.presentationSnapshot;
});

test('combina diário e capturas sem duplicar o mesmo dia', async()=>{
  const template=await readFile(new URL('../src/index.template.html',import.meta.url),'utf8');
  const start=template.indexOf('    function autoPauseDailyImpressions('),end=template.indexOf('    function cpaReportRows(',start);
  assert.ok(start>=0&&end>start);
  const campaign={nome_campanha_exato:'Campanha exata',datas_coleta:['2026-11-22']};
  const context={campaigns:[campaign],dailyByCampaign:new Map([['id',[{data:'2026-11-20',celulas:{B:{value:3}}},{data:'2026-11-21',celulas:{B:{value:0}}},{data:'2026-11-22',celulas:{B:{value:2}}}]]]),latestSnapshots:{dates:['2026-11-22']},snapshotsByCampaignName:new Map([['campanha exata',[{date:'2026-11-22',present:true,impressions:7}]]])};
  const env=vm.createContext({derivedContext:()=>context,databaseCampaign:()=>({id:'id'})});
  vm.runInContext(template.slice(start,end)+'globalThis.read=autoPauseDailyImpressions;',env);
  assert.equal(JSON.stringify(env.read({campaignName:'Campanha exata'})),JSON.stringify([{date:'2026-11-20',impressions:3},{date:'2026-11-22',impressions:7}]));
  assert.equal(JSON.stringify(env.read({campaignName:'Outra'})),'[]');
});
test('notificações antigas usam apenas capturas anteriores à pausa e identificadas sem ambiguidade',async()=>{
  const template=await readFile(new URL('../src/index.template.html',import.meta.url),'utf8');
  const start=template.indexOf('    function previousPauseReferenceImpressions('),end=template.indexOf('    function previousPauseReferenceClicks(',start);
  const capture=(at,date,impressions,customerId='2')=>({periodType:'D0',completedAtUtc:at,accounts:[{managerCustomerId:'1',customerId,date,queryComplete:true,campaigns:[{campaignId:'42',campaignName:'Referência',metricsAvailable:true,impressions}]}]});
  const snapshots=[capture('2026-12-01T10:00:00Z','2026-12-01',5),capture('2026-12-02T10:00:00Z','2026-12-02',4),capture('2026-12-02T12:00:00Z','2026-12-02',6),capture('2026-12-03T13:00:00Z','2026-12-03',9)];
  const env=vm.createContext({state:{database:{google_ads_api_capture_snapshots:snapshots}},dateLabel:date=>date});
  vm.runInContext(template.slice(start,end)+'globalThis.read=previousPauseReferenceImpressions;',env);
  assert.equal(JSON.stringify(env.read({id:'42',name:'Referência',at:'2026-12-03T12:00:00Z'})),JSON.stringify([{date:'2026-12-02',impressions:6},{date:'2026-12-01',impressions:5}]));
  snapshots.push(capture('2026-12-02T13:00:00Z','2026-12-02',2,'3'));
  assert.equal(JSON.stringify(env.read({id:'42',name:'Referência',at:'2026-12-03T12:00:00Z'})),'[]');
});
