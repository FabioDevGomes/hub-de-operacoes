import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const html=await readFile(new URL('../src/index.template.html',import.meta.url),'utf8');
const start=html.indexOf('    let baseChannel=null,overviewRemoteAutoCaptureRefreshPending='),end=html.indexOf("    if(typeof BroadcastChannel!=='undefined'){",start);
assert.ok(start>=0&&end>start);
async function harness({view='totals',fail=false,hold=false}={}){
  let focused=true,reads=0,renders=0,notices=0,hidden=0,localRenders=0,release;const handlers={};
  const window={setTimeout,addEventListener:(name,fn)=>{handlers[name]=fn},HubDeferredCaptureNotice:{create:()=>({show:()=>notices++,hide:()=>hidden++})}};
  const document={hidden:false,hasFocus:()=>focused,dispatchEvent(){},addEventListener:(name,fn)=>{handlers[name]=fn}};
  const context=vm.createContext({window,document,location:{reload(){}},state:{activeView:view,database:{}},bulkDiaryRefresh:null,HubBulkDiaryRefresh:{create:()=>({})},HubPauseRemoteRefresh:{create:()=>({})},$:()=>null,restoreLocalBase:async()=>{reads++;if(fail)throw Error('failed');if(hold&&reads===1)await new Promise(resolve=>{release=resolve});return true},renderStatus(){},recordOverviewRemoteRefresh(){},recordCaptureTiming(){},overviewController:{render:()=>renders++},publishLatestGoogleAdsImpressionSnapshot(){},deliverGoogleAdsAutoNotifications(){},refreshOverviewBillingSource(){},renderTotals(){localRenders++},toast(){},console,performance,CustomEvent:class{},setTimeout,clearTimeout});
  vm.runInContext(await readFile(new URL('../src/overview/deferred-capture-refresh.js',import.meta.url),'utf8'),context);
  vm.runInContext(html.slice(start,end)+';globalThis.mark=()=>{overviewRemoteAutoCaptureRefreshPending=true;remoteCaptureRefresh.mark()};globalThis.pending=()=>remoteCaptureRefresh.isPending();globalThis.markLocal=markLocalCaptureVisualPending;',context);
  return{context,handlers,focus:()=>{focused=true},unfocus:()=>{focused=false;handlers.blur()},release:()=>release(),get reads(){return reads},get renders(){return renders},get notices(){return notices},get hidden(){return hidden},get localRenders(){return localRenders}};
}
test('remote update is deferred in focus and applied once after blur',async()=>{const h=await harness();h.context.mark();h.context.mark();assert.equal(h.reads,0);assert.equal(h.notices,2);h.unfocus();await new Promise(resolve=>setImmediate(resolve));assert.equal(h.reads,1);assert.equal(h.renders,1);assert.equal(h.context.pending(),false)});
test('other screen does not gain a Visão Geral redraw; failure stays pending',async()=>{const h=await harness({view:'time'});h.context.mark();h.unfocus();await new Promise(resolve=>setImmediate(resolve));assert.equal(h.reads,1);assert.equal(h.renders,0);const failed=await harness({fail:true});failed.context.mark();failed.unfocus();await new Promise(resolve=>setImmediate(resolve));assert.equal(failed.context.pending(),true)});
test('local capture defers visual work until blur and coalesces updates',async()=>{const h=await harness();h.context.markLocal();h.context.markLocal();assert.equal(h.localRenders,0);h.unfocus();assert.equal(h.localRenders,1);assert.equal(h.reads,0)});
test('returning focus during a remote read postpones the redraw',async()=>{const h=await harness({hold:true});h.context.mark();h.unfocus();h.focus();h.release();await new Promise(resolve=>setImmediate(resolve));assert.equal(h.renders,0);assert.equal(h.context.pending(),true);h.unfocus();await new Promise(resolve=>setImmediate(resolve));assert.equal(h.renders,1);assert.equal(h.context.pending(),false)});
test('notice closes only when both local and remote updates finish',async()=>{const h=await harness({hold:true});h.context.mark();h.context.markLocal();h.unfocus();assert.equal(h.hidden,0);h.release();await new Promise(resolve=>setImmediate(resolve));assert.equal(h.hidden,1);const f=await harness({fail:true});f.context.mark();f.unfocus();await new Promise(resolve=>setImmediate(resolve));assert.equal(f.hidden,0);assert.equal(f.context.pending(),true)});
