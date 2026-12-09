import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const code=readFileSync(new URL('../src/overview/automatic-pause-diagnostics.js',import.meta.url),'utf8');
function setup(){
  const data=new Map(),storage={get length(){return data.size},key:i=>[...data.keys()][i]??null,getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
  function tab(id,visibility){const box={localStorage:storage,crypto:{randomUUID:()=>id},document:{visibilityState:visibility,hasFocus:()=>visibility==='visible',addEventListener(){}},location:{href:'http://127.0.0.1:8765/'},URL,Date,Set,Array,Object,Number,Math,JSON,addEventListener(){}};vm.createContext(box);vm.runInContext(code,box);return box.HubAutomaticPauseDiagnostics}
  return{tab,data};
}
test('duas abas registram marcos correlacionados sem dados não autorizados',()=>{
  const f=setup(),a=f.tab('a','visible'),b=f.tab('b','hidden');
  a.record('capture-performance',{captureCorrelation:'capture-1',stage:'capture-save-end',role:'snapshots',durationMs:123.5,unwanted:'segredo'});
  b.record('capture-performance',{captureCorrelation:'capture-1',stage:'remote-restore-start',role:'visao-geral'});
  const events=a.getEvents().filter(e=>e.type==='capture-performance');assert.equal(events.length,2);assert.ok(events.every(e=>e.captureCorrelation==='capture-1'));assert.equal(events[0].durationMs,124);assert.equal(events[1].visibility,'hidden');assert.equal(JSON.stringify(events).includes('segredo'),false);
});
test('monitor desativado não registra novas medições',()=>{const f=setup(),a=f.tab('a','visible');a.setEnabled(false);a.record('capture-performance',{captureCorrelation:'capture-2',stage:'capture-save-start'});assert.equal(a.getEvents().some(e=>e.captureCorrelation==='capture-2'),false)});
test('medições do Diário registram duração sem nome ou identificador da campanha',()=>{const a=setup().tab('diary','visible');a.record('diary-performance',{stage:'snapshot-title',durationMs:127.4,campaignName:'privado',campaignId:'privado'});const e=a.getEvents().find(item=>item.type==='diary-performance');assert.equal(e.stage,'snapshot-title');assert.equal(e.durationMs,127);assert.equal(JSON.stringify(e).includes('privado'),false)});
test('marcos de inicialização do Diário medem etapas sem ativar diagnóstico da Visão Geral',()=>{
  const html=readFileSync(new URL('../src/index.template.html',import.meta.url),'utf8'),line=html.split('\n').find(value=>value.includes('const markBaseStage=key=>'));assert.ok(line);
  let now=100;const recorded=[],ctx=vm.createContext({diagnosticsRequested:false,diagnosticStartup:true,baseStageStartedAt:0,baseLoadStages:{},performance:{now:()=>now},HubAutomaticPauseDiagnostics:{record:(type,details)=>recorded.push({type,...details})}});
  vm.runInContext(line+';globalThis.mark=markBaseStage;',ctx);ctx.mark('campaignBaseReadMs');now=160;ctx.mark('normalizationMs');assert.deepEqual(recorded.map(e=>[e.stage,e.durationMs]),[['campaignBaseReadMs',100],['normalizationMs',60]]);
  assert.match(html,/diagnosticStartup:true,onProgress:/);assert.match(html,/stage:'post-base-render'/);assert.match(html,/stage:'before-initial-render'/);
});
test('exportação reúne as abas abertas quando localStorage está cheio',async()=>{
  const channels=[],downloads=[];class Channel{constructor(){channels.push(this)}postMessage(data){for(const channel of channels)if(channel!==this)channel.onmessage?.({data})}}
  const storage={get length(){return 0},key(){return null},getItem(){return null},setItem(){throw Object.assign(new Error('cheio'),{name:'QuotaExceededError'})}};
  function tab(id){const box={localStorage:storage,BroadcastChannel:Channel,crypto:{randomUUID:()=>id},document:{visibilityState:'visible',hasFocus:()=>true,addEventListener(){},createElement(){return{click(){}}}},location:{href:'http://127.0.0.1:8765/'},URL:{createObjectURL(blob){downloads.push(blob);return 'blob:test'},revokeObjectURL(){}},Blob,Date,Set,Map,Promise,Array,Object,Number,Math,JSON,setTimeout:fn=>{fn();return 0},addEventListener(){}};box.URL=Object.assign(URL,{createObjectURL:box.URL.createObjectURL,revokeObjectURL:box.URL.revokeObjectURL});vm.createContext(box);vm.runInContext(code,box);return box.HubAutomaticPauseDiagnostics}
  const a=tab('a'),b=tab('b');a.record('capture-performance',{captureCorrelation:'x',stage:'remote-restore-start'});b.record('capture-performance',{captureCorrelation:'x',stage:'capture-save-start'});await a.download();const report=JSON.parse(await downloads[0].text());assert.equal(report.eventCount,2);assert.deepEqual(report.events.map(e=>e.tabId).sort(),['a','b']);assert.equal(report.storageError,'QuotaExceededError');
});
test('eventos sobrevivem à reabertura usando o banco isolado',async()=>{
  const records=new Map(),downloads=[],storage={get length(){return 0},key(){return null},getItem(){return null},setItem(){throw Object.assign(new Error('cheio'),{name:'QuotaExceededError'})}};
  const db={objectStoreNames:{contains:()=>true},transaction(){return{objectStore(){return{put(event){records.set(event.eventId,event)},getAll(){const request={};queueMicrotask(()=>{request.result=[...records.values()];request.onsuccess()});return request}}}}}};
  const indexedDB={open(){const request={};queueMicrotask(()=>{request.result=db;request.onsuccess()});return request}};
  function tab(id){class FakeURL extends URL{}FakeURL.createObjectURL=blob=>(downloads.push(blob),'blob:test');FakeURL.revokeObjectURL=()=>{};const box={indexedDB,localStorage:storage,crypto:{randomUUID:()=>id},document:{visibilityState:'hidden',hasFocus:()=>false,addEventListener(){},createElement(){return{click(){}}}},location:{href:'http://127.0.0.1:8765/'},URL:FakeURL,Blob,Date,Set,Map,Promise,Array,Object,Number,Math,JSON,setTimeout:fn=>{fn();return 0},addEventListener(){}};vm.createContext(box);vm.runInContext(code,box);return box.HubAutomaticPauseDiagnostics}
  const original=tab('original');original.record('capture-performance',{captureCorrelation:'persistida',stage:'capture-save-start'});await Promise.resolve();const reopened=tab('reaberta');await Promise.resolve();await reopened.download();const report=JSON.parse(await downloads[0].text());assert.equal(report.events.filter(e=>e.captureCorrelation==='persistida').length,1);assert.equal(report.storageMode,'indexeddb-and-tab-memory');
});
test('captura automática propaga a correlação para o aviso e mede preparação e restauração',()=>{
  const html=readFileSync(new URL('../src/index.template.html',import.meta.url),'utf8');
  assert.match(html,/publishGoogleAdsAutoNotification\(notification,captureCorrelation\)/);assert.match(html,/notificationId:notification.id,captureCorrelation/);for(const stage of ['capture-save-start','capture-save-end','pause-inputs-start','pause-inputs-end','pause-projection-start','pause-projection-end','remote-received','remote-restore-start','remote-restore-end','remote-visual-start','remote-visual-end'])assert.ok(html.includes("'"+stage+"'"),stage);
});
test('aba ignora apenas o próprio aviso, preservando trabalhos pendentes e avisos de outras abas',()=>{
  const html=readFileSync(new URL('../src/index.template.html',import.meta.url),'utf8');
  const start=html.indexOf('    function handleAutomaticCaptureBroadcast('),end=html.indexOf('\n',start);assert.ok(start>=0&&end>start);
  const calls=[],ctx=vm.createContext({captureBroadcastInstanceId:'tab-a',remoteCaptureCorrelation:'previous',overviewRemoteAutoCaptureRefreshPending:true,overviewAutomaticPauseEvaluationPending:true,state:{activeView:'google-ads-create'},recordCaptureTiming:(id,stage)=>calls.push([id,stage]),deliverGoogleAdsAutoNotifications:()=>calls.push('deliver'),showCreationBaseUpdated:()=>calls.push('creation'),captureRefreshFocused:()=>true,remoteCaptureRefresh:{mark:()=>calls.push('mark')}});
  vm.runInContext(html.slice(start,end)+';globalThis.handle=handleAutomaticCaptureBroadcast;',ctx);
  ctx.handle({senderInstanceId:'tab-a',captureCorrelation:'own'});assert.equal(ctx.overviewRemoteAutoCaptureRefreshPending,true);assert.equal(ctx.overviewAutomaticPauseEvaluationPending,true);assert.equal(ctx.remoteCaptureCorrelation,'previous');assert.deepEqual(calls,[['own','self-notification-skipped'],'deliver']);
  calls.length=0;ctx.handle({senderInstanceId:'tab-b',captureCorrelation:'other'});assert.equal(ctx.remoteCaptureCorrelation,'other');assert.deepEqual(calls,[['other','remote-received'],'creation',['other','remote-deferred-focused'],'mark','deliver']);
  calls.length=0;ctx.handle({captureCorrelation:'legacy'});assert.equal(ctx.remoteCaptureCorrelation,'legacy');assert.ok(calls.includes('mark'));
  assert.match(html,/notificationId:notification\.id,captureCorrelation,senderInstanceId:captureBroadcastInstanceId/);
});
