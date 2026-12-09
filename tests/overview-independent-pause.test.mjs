import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {performance} from 'node:perf_hooks';
import {test} from 'node:test';
import {createRoot,format} from './helpers/view-dom.mjs';
import {withLocalPauseLock} from '../src/overview/local-pause-lock.mjs';
const localLock = (_locks, task) => withLocalPauseLock({request:(_name,_options,callback)=>callback({})}, task);

test('fresh capture can request evaluation without rendering the overview',async()=>{
  const seen=[],window={OverviewAutoPauseSequence:{run:async(snapshot,api)=>{seen.push({snapshot,negative:api.negativeEnabled()})}}};
  const context=vm.createContext({window,setTimeout,clearTimeout,setInterval:()=>0,clearInterval:()=>{},console});
  for(const file of ['overview-domain.js','overview/view.js'])vm.runInContext(await readFile(new URL('../src/'+file,import.meta.url),'utf8'),context);
  const {root,get}=createRoot();root.classList={toggle(){}};
  const controller=window.OverviewView.mount({root,state:{totalsMode:'consolidated',sortKey:'current',sortDir:'desc',campaignStatusFilter:'active',rate:5.1},getSnapshot:()=>{throw Error('render requested')},domain:window.OverviewDomain,format,preferences:{getItem:key=>key==='hub:google-ads:auto-pause-negative:v1'?'active':null,setItem(){}},actions:{}});
  const snapshot={rows:[],autoPauseEventCampaignIds:[],autoPauseHistory:[]};
  controller.evaluateAutomaticPauseSnapshot(snapshot);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(seen.length,1);assert.equal(seen[0].snapshot,snapshot);assert.equal(seen[0].negative,true);
  assert.equal(get('#totalsBody').innerHTML,'');
  assert.throws(()=>controller.evaluateAutomaticPauseSnapshot(null),/Projeção atual indisponível/);
});

test('independent evaluation respects confirmation, status and permissions using only simulated actions',async()=>{
  for(const scenario of [{accepted:false,status:'ENABLED',allowed:true,pause:false},{accepted:true,status:'ENABLED',allowed:true,pause:true},{accepted:true,status:'ENABLED',allowed:true,pause:true,diaryFail:true},{accepted:true,status:'PAUSED',allowed:true,pause:false},{accepted:true,status:'ENABLED',allowed:false,pause:false},{accepted:false,status:'ENABLED',allowed:true,pause:false,renderFails:true}]){
    const {accepted,status,allowed,pause,renderFails,diaryFail}=scenario;
    const calls=[],notifications=[],stored=new Map(),window={};
    const context=vm.createContext({window,setTimeout,clearTimeout,setInterval:()=>0,clearInterval:()=>{},performance,crypto:{randomUUID:()=> 'test-lease'},CustomEvent:class{constructor(type,options){this.type=type;this.detail=options?.detail}},console:renderFails?{error(){},warn(){}}:console});
    for(const file of ['overview-domain.js','overview/campaign-status-domain.js','overview/auto-pause-sequence.js','overview/view.js'])vm.runInContext(await readFile(new URL('../src/'+file,import.meta.url),'utf8'),context);
    const {root,get}=createRoot();root.classList={toggle(){}};root.ownerDocument.dispatchEvent=()=>true;
    const actions={
      withLocalPauseLock:localLock,
      beginAutoPauseHubExecution:async()=>{calls.push('lease');return{acquired:true}},heartbeatAutoPauseHubExecution:async()=>true,endAutoPauseHubExecution:async()=>{calls.push('release')},
      confirmAutomaticPauseProductGroup:async()=>{calls.push('confirm');return accepted},
      checkGoogleAdsCampaignCapabilities:async()=>{calls.push('capabilities');return{enabled:allowed,allowedOperations:allowed?['pause_campaign']:[]}},
      readGoogleAdsCampaignConfiguration:async()=>{calls.push('configuration');return{managerCustomerId:'1234567890',customerId:'0987654321',campaigns:[{campaignId:'42',campaignStatus:status}]}},
      changeGoogleAdsCampaignStatus:async()=>{calls.push('pause');return{status:'PAUSED',changed:true,verifiedAtUtc:'2026-11-01T12:00:10Z'}},
      recordAutomaticPauseInDiary:async()=>{calls.push('diary');if(diaryFail)throw Error('diary failure');return{recorded:true,autoPauseHistory:[]}},
      notifyAutomaticPause:item=>notifications.push(item),
    };
    const controller=window.OverviewView.mount({root,state:{totalsMode:'consolidated',sortKey:'current',sortDir:'desc',campaignStatusFilter:'active',rate:5.1},getSnapshot:()=>{throw Error('render requested')},domain:window.OverviewDomain,format,preferences:{getItem:key=>key==='hub:google-ads:auto-pause-negative:v1'?'active':stored.get(key)||null,setItem:(key,value)=>stored.set(key,value)},actions});
    if(renderFails)Object.defineProperty(get('#overviewAutoPauseMode'),'textContent',{configurable:true,set(){throw Error('UI unavailable')}});
    const snapshot={rows:[{campaignId:'local-1',remainingValue:-10,c:{_status:'ativa',nome_campanha_exato:'Campanha'},identity:{name:'Campanha'},googleAdsCampaignAction:{mappingStatus:'mapped',managerCustomerId:'1234567890',customerId:'0987654321',campaignId:'42',campaignStatus:'ENABLED',observedAt:'2026-11-01T12:00:00Z'}}],autoPauseEventCampaignIds:[],autoPauseHistory:[],apiCaptureSnapshots:[]};
    const completed=await controller.evaluateAutomaticPauseSnapshot(snapshot);
    assert.ok(calls.includes('confirm'));
    if(pause)assert.equal(completed,!diaryFail,'pausa registrada independe do e-mail; falha no Diário permanece bloqueada');
    assert.equal(calls.includes('pause'),pause);
    assert.equal(calls.includes('diary'),pause);
    if(pause){assert.equal(notifications.length,1);assert.match(notifications[0].details.candidatesHtml,/Campanha/);assert.ok(notifications[0].details.product)}else assert.equal(notifications.length,0);
  }
});

test('a newer capture is queued while the current evaluation runs',async()=>{
  const seen=[];let finishFirst;
  const window={OverviewAutoPauseSequence:{run:(snapshot)=>{seen.push(snapshot.id);return seen.length===1?new Promise(resolve=>{finishFirst=resolve}):Promise.resolve()}}};
  const context=vm.createContext({window,setTimeout:(fn,ms)=>setTimeout(fn,Math.min(ms,5)),clearTimeout,setInterval:()=>0,clearInterval:()=>{},console});
  for(const file of ['overview-domain.js','overview/view.js'])vm.runInContext(await readFile(new URL('../src/'+file,import.meta.url),'utf8'),context);
  const {root}=createRoot();root.classList={toggle(){}};
  const controller=window.OverviewView.mount({root,state:{totalsMode:'consolidated',sortKey:'current',sortDir:'desc',campaignStatusFilter:'active',rate:5.1},getSnapshot:()=>{throw Error('render requested')},domain:window.OverviewDomain,format,preferences:{getItem:()=>null,setItem(){}},actions:{}});
  controller.evaluateAutomaticPauseSnapshot({id:'first',rows:[]});
  controller.evaluateAutomaticPauseSnapshot({id:'second',rows:[]});
  controller.evaluateAutomaticPauseSnapshot({id:'latest',rows:[]});
  finishFirst();await new Promise(resolve=>setTimeout(resolve,35));
  assert.deepEqual(seen,['first','latest']);
});

test('evaluation completion waits for the whole queued sequence',async()=>{
  let finishFirst,finishSecond;const seen=[];
  const window={OverviewAutoPauseSequence:{run:snapshot=>{seen.push(snapshot.id);return new Promise(resolve=>{if(snapshot.id==='first')finishFirst=resolve;else finishSecond=resolve})}}};
  const context=vm.createContext({window,setTimeout:(fn,ms)=>setTimeout(fn,Math.min(ms,5)),clearTimeout,setInterval:()=>0,clearInterval:()=>{},console});
  for(const file of ['overview-domain.js','overview/view.js'])vm.runInContext(await readFile(new URL('../src/'+file,import.meta.url),'utf8'),context);
  const {root}=createRoot();root.classList={toggle(){}};
  const controller=window.OverviewView.mount({root,state:{totalsMode:'consolidated',sortKey:'current',sortDir:'desc',campaignStatusFilter:'active',rate:5.1},getSnapshot:()=>({rows:[]}),domain:window.OverviewDomain,format,preferences:{getItem:()=>null,setItem(){}},actions:{}});
  let done=false;const first=controller.evaluateAutomaticPauseSnapshot({id:'first',rows:[]}).then(value=>{done=true;return value});
  const second=controller.evaluateAutomaticPauseSnapshot({id:'second',rows:[]});finishFirst();
  while(!finishSecond)await new Promise(resolve=>setTimeout(resolve,5));
  assert.equal(done,false);assert.deepEqual(seen,['first','second']);finishSecond();
  assert.equal(await first,true);assert.equal(await second,true);
});

test('age, zero-impression and click rules receive the fresh capture and retain their safeguards',async()=>{
  let results;const window={OverviewAutoPauseSequence:{run:async(snapshot,api)=>{results={age:api.evaluateAge(snapshot),zero:api.evaluateZero(snapshot),clicks:api.evaluateClicks(snapshot),product:api.evaluateProduct(snapshot),reference:api.evaluateReference(snapshot)}}}};
  const context=vm.createContext({window,setTimeout,clearTimeout,setInterval:()=>0,clearInterval:()=>{},console});
  for(const file of ['overview-domain.js','overview/campaign-status-domain.js','overview/view.js'])vm.runInContext(await readFile(new URL('../src/'+file,import.meta.url),'utf8'),context);
  window.CampaignStatusDomain=context.CampaignStatusDomain;
  const {root}=createRoot();root.classList={toggle(){}};
  const controller=window.OverviewView.mount({root,state:{totalsMode:'consolidated',sortKey:'current',sortDir:'desc',campaignStatusFilter:'active',rate:5.1},getSnapshot:()=>{throw Error('render requested')},domain:window.OverviewDomain,format,preferences:{getItem:()=>null,setItem(){}},actions:{}});
  const info={mappingStatus:'mapped',managerCustomerId:'1234567890',customerId:'0987654321',campaignId:'42',campaignStatus:'ENABLED'};
  const row={campaignId:'eligible',c:{_status:'ativa',nome_campanha_exato:'Campanha',data_inicio_confirmada:'2020-01-01'},identity:{name:'Campanha'},googleAdsCampaignAction:info,zeroImpressionDays:31,consolidatedTotals:{impressions:0,clicks:15,observed:{impressions:1,clicks:1}},hasDiarySale:false};
  const snapshot={rows:[row,{...row,campaignId:'protected',hasDiarySale:true},{...row,campaignId:'unknown',consolidatedTotals:{impressions:null,clicks:null,observed:{}}}],apiCaptureSnapshots:[],autoPauseHistory:[]};
  controller.evaluateAutomaticPauseSnapshot(snapshot);await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(Array.from(results.age.candidates,x=>x.internalCampaignId),['eligible','protected']);
  assert.deepEqual(Array.from(results.zero.candidates,x=>x.internalCampaignId),['eligible','protected','unknown']);
  assert.deepEqual(Array.from(results.clicks.candidates,x=>x.internalCampaignId),['eligible']);
  assert.equal(results.clicks.protectedSales,1);assert.equal(results.clicks.missingClicksCount,1);
  assert.equal(results.product.candidates.length,0);assert.equal(results.reference.candidates.length,0);
});

test('product rule resolves status against the fresh capture history instead of the displayed screen',async()=>{
  let observed;const window={OverviewAutoPauseSequence:{run:async(snapshot,api)=>api.evaluateProduct(snapshot)}};
  const context=vm.createContext({window,setTimeout,clearTimeout,setInterval:()=>0,clearInterval:()=>{},console});
  for(const file of ['overview-domain.js','overview/view.js'])vm.runInContext(await readFile(new URL('../src/'+file,import.meta.url),'utf8'),context);
  window.CampaignStatusDomain={resolveCampaignStatus:input=>{observed=input;return{status:'pausada',actionStatus:'PAUSED',autoPauseCurrent:false}}};
  const {root}=createRoot();root.classList={toggle(){}};
  const domain={...window.OverviewDomain,qualifyingActiveClickProductGroups:()=>new Map()};
  const controller=window.OverviewView.mount({root,state:{totalsMode:'consolidated',sortKey:'current',sortDir:'desc',campaignStatusFilter:'active',rate:5.1},getSnapshot:()=>{throw Error('render requested')},domain,format,preferences:{getItem:()=>null,setItem(){}},actions:{}});
  const timestamp='2026-11-01T12:00:10Z',snapshot={rows:[{campaignId:'local-1',c:{_status:'ativa'},googleAdsCampaignAction:{}}],apiCaptureSnapshots:[],autoPauseHistory:[{campaignId:'local-1',occurredAtUtc:timestamp}]};
  controller.evaluateAutomaticPauseSnapshot(snapshot);await new Promise(resolve=>setImmediate(resolve));
  assert.equal(observed.diaryPauseAt,Date.parse(timestamp));
});

test('reference rule selects the eligible competitor and blocks incomplete data',async()=>{
  const results=[];const window={OverviewAutoPauseSequence:{run:async(snapshot,api)=>{results.push(api.evaluateReference(snapshot))}}};
  const context=vm.createContext({window,setTimeout,clearTimeout,setInterval:()=>0,clearInterval:()=>{},console});
  for(const file of ['overview-domain.js','overview/view.js'])vm.runInContext(await readFile(new URL('../src/'+file,import.meta.url),'utf8'),context);
  const market=window.OverviewView.referenceMarket;
  assert.equal(market('Produto (GM-BB-AT/DE)'),market('Produto (GM-BB-DE/AT)'));
  assert.notEqual(market('Produto (GM-BB-US)'),market('Produto (GM-BB-DE/AT)'));
  assert.notEqual(market('Produto (GM-BB-DE)'),market('Produto (GM-BB-DE/AT)'));
  assert.equal(market('Produto (GM-BB-Mundo)'),'WORLD');
  assert.equal(market('Produto sem país'),null);
  const {root}=createRoot();root.classList={toggle(){}};
  const controller=window.OverviewView.mount({root,state:{totalsMode:'consolidated',sortKey:'current',sortDir:'desc',campaignStatusFilter:'active',rate:5.1},getSnapshot:()=>{throw Error('render requested')},domain:window.OverviewDomain,format,preferences:{getItem:()=>null,setItem(){}},actions:{}});
  const campaign=(id,googleId,impressions,clicks)=>({campaignInternalId:id,campaignId:googleId,campaignName:`${id} (GM-BB-US)`,campaignStatus:'ENABLED',mappingStatus:'mapped',metricsAvailable:true,impressions,clicks});
  const row=id=>({campaignId:id,productKey:'product',identity:{name:id,product:'Produto'},c:{nome_campanha_exato:id,_status:'ativa'},consolidatedTotals:{impressions:id==='reference'?120:10,clicks:id==='reference'?2:0,observed:{impressions:1,clicks:1}}});
  const account={managerCustomerId:'1234567890',customerId:'0987654321',date:'2026-11-01',queryComplete:true,configurationComplete:true,campaigns:[campaign('reference','42',120,2),campaign('competitor','43',10,0)]};
  const capture={id:'capture',completedAtUtc:'2026-11-01T12:00:00Z',periodType:'D0',accounts:[account]};
  const snapshot={rows:[row('reference'),row('competitor')],apiCaptureSnapshots:[capture],autoPauseHistory:[]};
  controller.evaluateAutomaticPauseSnapshot(snapshot);await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(Array.from(results[0].candidates,x=>x.internalCampaignId),['competitor']);
  const otherMarket={...snapshot,apiCaptureSnapshots:[{...capture,accounts:[{...account,campaigns:[campaign('reference','42',120,2),{...campaign('competitor','43',10,0),campaignName:'competitor (GM-BB-DE/AT)'}]}]}]};
  controller.evaluateAutomaticPauseSnapshot(otherMarket);await new Promise(resolve=>setImmediate(resolve));assert.equal(results.at(-1).candidates.length,0);
  results.pop();
  const incomplete={...snapshot,apiCaptureSnapshots:[{...capture,accounts:[{...account,queryComplete:false}]}]};
  controller.evaluateAutomaticPauseSnapshot(incomplete);await new Promise(resolve=>setImmediate(resolve));
  assert.equal(results[1].candidates.length,0);assert.equal(results[1].blockedProducts,1);
  const paused={...snapshot,autoPauseHistory:[{campaignId:'competitor',occurredAtUtc:'2026-11-01T12:00:10Z'}]};
  controller.evaluateAutomaticPauseSnapshot(paused);await new Promise(resolve=>setImmediate(resolve));
  assert.equal(results[2].candidates.length,0);assert.equal(results[2].pausedProducts,1);
});

test('product performance rule uses fresh captures and protects a campaign with a sale',async()=>{
  const results=[];const window={OverviewAutoPauseSequence:{run:async(snapshot,api)=>{results.push(api.evaluateProduct(snapshot))}}};
  const context=vm.createContext({window,setTimeout,clearTimeout,setInterval:()=>0,clearInterval:()=>{},console});
  for(const file of ['overview-domain.js','overview/campaign-status-domain.js','overview/view.js'])vm.runInContext(await readFile(new URL('../src/'+file,import.meta.url),'utf8'),context);
  window.CampaignStatusDomain=context.CampaignStatusDomain;
  const {root}=createRoot();root.classList={toggle(){}};
  const row=(id,googleId)=>({campaignId:id,productKey:'product',identity:{name:id,product:'Produto'},c:{nome_campanha_exato:id,_status:'ativa'},googleAdsCampaignAction:{mappingStatus:'mapped',managerCustomerId:'1234567890',customerId:'0987654321',campaignId:googleId,campaignStatus:'ENABLED'}});
  const rows=[row('fast','42'),row('slow','43')];
  const domain={...window.OverviewDomain,qualifyingActiveClickProductGroups:()=>new Map([['product',rows]])};
  const controller=window.OverviewView.mount({root,state:{totalsMode:'consolidated',sortKey:'current',sortDir:'desc',campaignStatusFilter:'active',rate:5.1},getSnapshot:()=>{throw Error('render requested')},domain,format,preferences:{getItem:()=>null,setItem(){}},actions:{}});
  const campaign=(id,googleId,impressions)=>({campaignInternalId:id,campaignId:googleId,campaignName:id,campaignStatus:'ENABLED',mappingStatus:'mapped',metricsAvailable:true,impressions,clicks:1});
  const capture=(id,time,fast,slow)=>({id,completedAtUtc:`2026-11-01T${time}:00Z`,periodType:'D0',accounts:[{managerCustomerId:'1234567890',customerId:'0987654321',date:'2026-11-01',queryComplete:true,configurationComplete:true,campaigns:[campaign('fast','42',fast),campaign('slow','43',slow)]}]});
  const snapshot={rows,apiCaptureSnapshots:[capture('one','10:00',0,0),capture('two','11:00',110,60),capture('three','12:00',120,110)],autoPauseHistory:[]};
  controller.evaluateAutomaticPauseSnapshot(snapshot);await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(Array.from(results[0].candidates,x=>x.internalCampaignId),['slow']);
  controller.evaluateAutomaticPauseSnapshot({...snapshot,rows:[rows[0],{...rows[1],hasDiarySale:true}]});await new Promise(resolve=>setImmediate(resolve));
  assert.equal(results[1].candidates.length,0);assert.equal(results[1].protectedSales,1);
});

test('independent evaluation never pauses when the execution authority is unavailable',async()=>{
  const calls=[],window={};
  const context=vm.createContext({window,setTimeout,clearTimeout,setInterval:()=>0,clearInterval:()=>{},performance,crypto:{randomUUID:()=> 'test-lease'},console});
  for(const file of ['overview-domain.js','overview/auto-pause-sequence.js','overview/view.js'])vm.runInContext(await readFile(new URL('../src/'+file,import.meta.url),'utf8'),context);
  const {root}=createRoot();root.classList={toggle(){}};
  const controller=window.OverviewView.mount({root,state:{totalsMode:'consolidated',sortKey:'current',sortDir:'desc',campaignStatusFilter:'active',rate:5.1},getSnapshot:()=>{throw Error('render requested')},domain:window.OverviewDomain,format,preferences:{getItem:key=>key==='hub:google-ads:auto-pause-negative:v1'?'active':null,setItem(){}},actions:{beginAutoPauseHubExecution:async()=>({acquired:false}),endAutoPauseHubExecution:async()=>{},confirmAutomaticPauseProductGroup:async()=>{calls.push('confirm');return true},changeGoogleAdsCampaignStatus:async()=>{calls.push('pause')}}});
  controller.evaluateAutomaticPauseSnapshot({rows:[{campaignId:'local-1',remainingValue:-1,c:{_status:'ativa'},googleAdsCampaignAction:{mappingStatus:'mapped',managerCustomerId:'1234567890',customerId:'0987654321',campaignId:'42',campaignStatus:'ENABLED'}}],apiCaptureSnapshots:[],autoPauseHistory:[]});
  await new Promise(resolve=>setTimeout(resolve,25));assert.deepEqual(calls,[]);
});

test('cancelled reference evaluation identifies the current capture and never pauses',async()=>{
  const calls=[],window={};const context=vm.createContext({window,setTimeout,clearTimeout,setInterval:()=>0,clearInterval:()=>{},performance,crypto:{randomUUID:()=> 'test-lease'},console});
  for(const file of ['overview-domain.js','overview/auto-pause-sequence.js','overview/view.js'])vm.runInContext(await readFile(new URL('../src/'+file,import.meta.url),'utf8'),context);
  const {root}=createRoot();root.classList={toggle(){}};
  const actions={withLocalPauseLock:localLock,beginAutoPauseHubExecution:async()=>({acquired:true}),endAutoPauseHubExecution:async()=>{},confirmAutomaticPauseProductGroup:async()=>false,cancelAutoPauseServerProduct:async input=>{calls.push(input);return{}},changeGoogleAdsCampaignStatus:async()=>{throw Error('unexpected pause')}};
  const controller=window.OverviewView.mount({root,state:{totalsMode:'consolidated',sortKey:'current',sortDir:'desc',campaignStatusFilter:'active',rate:5.1},getSnapshot:()=>{throw Error('render requested')},domain:window.OverviewDomain,format,preferences:{getItem:key=>key==='hub:google-ads:auto-pause-reference-competitor:v1'?'active':null,setItem(){}},actions});
  const campaign=(id,googleId,impressions,clicks)=>({campaignInternalId:id,campaignId:googleId,campaignName:`${id} (GM-BB-US)`,campaignStatus:'ENABLED',mappingStatus:'mapped',metricsAvailable:true,impressions,clicks});
  const row=id=>({campaignId:id,productKey:'product',identity:{name:id,product:'Produto'},c:{nome_campanha_exato:id,_status:'ativa'},consolidatedTotals:{impressions:id==='reference'?120:10,clicks:id==='reference'?2:0,observed:{impressions:1,clicks:1}}});
  const snapshot={rows:[row('reference'),row('competitor')],apiCaptureSnapshots:[{id:'fresh-capture',completedAtUtc:'2026-11-01T12:00:00Z',periodType:'D0',accounts:[{managerCustomerId:'1234567890',customerId:'0987654321',date:'2026-11-01',queryComplete:true,configurationComplete:true,campaigns:[campaign('reference','42',120,2),campaign('competitor','43',10,0)]}]}],autoPauseHistory:[]};
  controller.evaluateAutomaticPauseSnapshot(snapshot);await new Promise(resolve=>setTimeout(resolve,30));
  assert.equal(calls.length,0);
});
