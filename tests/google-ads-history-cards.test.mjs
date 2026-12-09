import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const source=await readFile(new URL('../src/google-ads/google-ads-view.mjs',import.meta.url),'utf8');
const start=source.indexOf('  function renderCaptureHistoryDetails(record)'),end=source.indexOf('  let reconciledCaptureHistoryCache',start);
assert.ok(start>=0&&end>start);
const ctx=vm.createContext({state:{captureHistoryPageLimits:new Map()},escapeHtml:value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;'),integer:String,historyFieldLabels:{impressions:'Impressões no dia'},captureHistoryDelta:()=>'+2',captureHistoryValue:(_key,value)=>String(value),captureHistoryTimestamp:String,googleAdsCampaignBatchFinalUrlIndex:()=>new Map(),getCampaignBatchSnapshot:()=>({}),centralFinalUrls:new Map(),historyFinalHostCache:null,historyFinalHostResult:()=>({status:'unavailable',hosts:[]}),renderCaptureHistoryAutomaticPauseDetail:()=>'',captureHistoryCanRecordObservedPause:()=>false,onOpenCampaignList:null,onOpenCampaignDiary:()=>{}});
vm.runInContext(source.slice(start,end)+'globalThis.renderDetails=renderCaptureHistoryDetails;',ctx);
test('cartões preservam alterações e só habilitam Diário para campanha vinculada',()=>{
  const result=ctx.renderDetails({id:'r',periodType:'manual',changes:[{date:'2026-11-28',campaignInternalId:'local-1',campaignName:'Oferta <A>',customerId:'1234567890',fields:[{key:'impressions',before:8,after:10}]},{date:'2026-11-28',campaignName:'Sem vínculo',fields:[]}]});
  assert.match(result,/google-ads-history-card/);assert.match(result,/Oferta &lt;A&gt;/);assert.match(result,/Impressões no dia/);assert.match(result,/8.*→.*10/);assert.match(result,/data-google-ads-history-diary="0"\s+aria-label/);assert.match(result,/data-google-ads-history-diary="1" disabled/);assert.doesNotMatch(result,/Termos · ontem/);
});
test('prioriza cliques, impressões e outros antes de paginar, preservando índices e a ordem dentro de cada grupo',()=>{
  const change=(name,fields)=>({date:'2026-11-28',campaignInternalId:'id-'+name,campaignName:name,fields:fields.map(key=>({key,before:0,after:1}))});
  const changes=[change('outro-1',['budgetAmountMicros']),change('impressoes-1',['impressions']),change('cliques-1',['clicks']),change('ambos',['impressions','clicks']),change('impressoes-2',['impressions']),change('outro-2',['targetCpaMicros'])];
  const before=JSON.stringify(changes),html=ctx.renderDetails({id:'ordem',periodType:'manual',changes});
  const names=['cliques-1','ambos','impressoes-1','impressoes-2','outro-1','outro-2'];
  assert.deepEqual(Array.from(html.matchAll(/aria-label="Abrir Diário de ([^"]+)"/g),match=>match[1]),names);
  assert.deepEqual(Array.from(html.matchAll(/data-google-ads-history-diary="(\d+)"/g),match=>Number(match[1])),[2,3,1,4,0,5]);
  assert.equal(JSON.stringify(changes),before);
  const many=Array.from({length:23},(_,i)=>change('outro-'+i,['campaignStatus']));many.push(change('clique-final',['clicks']));
  const paged=ctx.renderDetails({id:'paginado',periodType:'manual',changes:many});
  assert.match(paged,/data-google-ads-history-diary="23"[^>]*aria-label="Abrir Diário de clique-final"/);
  assert.equal(Array.from(paged.matchAll(/data-google-ads-history-diary=/g)).length,20);
  assert.match(paged,/Carregar mais 4 · 20 de 24/);
});
test('exibe somente domínios do cache e mantém URL completa quando disponível',()=>{
  const change={date:'2026-11-28',campaignName:'Exemplo',customerId:'1234567890',campaignId:'7',fields:[]};
  ctx.historyFinalHostResult=()=>({status:'found',hosts:['a.example.com','b.example.com']});
  let html=ctx.renderDetails({id:'r',periodType:'manual',changes:[change]});
  assert.match(html,/Domínios de anúncio ativo: a\.example\.com · b\.example\.com/);assert.match(html,/URL completa indisponível/);assert.doesNotMatch(html,/href="https:\/\/a\.example\.com/);
  ctx.googleAdsCampaignBatchFinalUrlIndex=()=>new Map([['1234567890:7','https://a.example.com/path']]);
  html=ctx.renderDetails({id:'r',periodType:'manual',changes:[change]});assert.match(html,/href="https:\/\/a\.example\.com\/path"/);assert.doesNotMatch(html,/Domínios de anúncio ativo/);
});
test('atalho abre o Diário pelo identificador exato e rejeita campanha ausente',async()=>{
  const template=await readFile(new URL('../src/index.template.html',import.meta.url),'utf8');
  const line=template.split('\n').find(row=>row.includes('function openNotificationCampaignDiary(detail)'));
  assert.ok(line);const opened=[],alerts=[];
  const env=vm.createContext({state:{database:{campanhas:[{id:'id-correto'}]}},showProduct:(...args)=>opened.push(args),toast:message=>alerts.push(message)});
  vm.runInContext(line,env);env.openNotificationCampaignDiary({campaignName:'Campanha',campaignInternalId:'id-correto'});env.openNotificationCampaignDiary({campaignName:'Campanha',campaignInternalId:'id-ausente'});
  assert.deepEqual(opened,[['Campanha','api','id-correto']]);assert.equal(alerts.length,1);
});
