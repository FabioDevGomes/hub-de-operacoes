import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {test} from 'node:test';

const source=await readFile(new URL('../src/index.template.html',import.meta.url),'utf8');
const start=source.indexOf('    let independentPauseProjectionPromise='),end=source.indexOf('    function refreshOverviewAfterGoogleAdsCapture(',start);
assert.ok(start>=0&&end>start);
function makeContext(prepare){
  const accepted=[],errors=[];
  const context=vm.createContext({state:{totalsMode:'consolidated'},lastAutomaticCaptureCorrelation:'test',recordCaptureTiming(){},performance:{now:()=>0},prepareOverviewTableSnapshot:prepare,ensureOverviewController:()=>({evaluateAutomaticPauseSnapshot:snapshot=>accepted.push(snapshot)}),console:{error:(...args)=>errors.push(args)},toast:message=>errors.push(message)});
  vm.runInContext(source.slice(start,end)+';globalThis.request=requestIndependentAutomaticPauseEvaluation;',context);
  return{context,accepted,errors};
}
test('requests an evaluation from a fresh projection without rendering',async()=>{
  const snapshot={rows:[]},{context,accepted,errors}=makeContext(async()=>snapshot);
  await context.request();assert.deepEqual(accepted,[snapshot]);assert.deepEqual(errors,[]);
});
test('retries aborted projections and reports persistent errors',async()=>{
  let attempts=0;const snapshot={rows:[]},{context,accepted,errors}=makeContext(async()=>{if(++attempts<3)throw Object.assign(Error('changed'),{name:'AbortError'});return snapshot});
  await context.request();assert.equal(attempts,3);assert.deepEqual(accepted,[snapshot]);assert.deepEqual(errors,[]);
  const failed=makeContext(async()=>{throw Error('unavailable')});await failed.context.request();assert.equal(failed.accepted.length,0);assert.equal(failed.errors.length,2);
});
test('a capture arriving during projection causes a new projection after the first',async()=>{
  let finish,attempts=0;const first={rows:[],id:'first'},latest={rows:[],id:'latest'};
  const {context,accepted}=makeContext(()=>++attempts===1?new Promise(resolve=>{finish=resolve}):Promise.resolve(latest));
  const running=context.request();context.request();finish(first);await running;
  assert.equal(attempts,2);assert.deepEqual(accepted,[first,latest]);
});
test('capture requests independent evaluation while rendering skips automatic evaluation',async()=>{
  const begin=source.indexOf('    function refreshOverviewAfterGoogleAdsCapture('),finish=source.indexOf('    let googleAdsAutoUpdater=',begin),calls=[];
  assert.ok(begin>=0&&finish>begin);
  const context=vm.createContext({state:{googleAdsSourceMode:'api',totalsMode:'consolidated'},overviewAutomaticPauseEvaluationPending:false,queueCoordinatedPauseEvaluation:()=>calls.push('evaluate'),renderTotals:options=>calls.push(options),performance:{now:()=>0},console,toast(){}});
  vm.runInContext(source.slice(begin,finish)+';globalThis.refresh=refreshOverviewAfterGoogleAdsCapture;',context);
  context.refresh({evaluateAutomaticPauses:true});assert.equal(calls[0],'evaluate');assert.equal(calls[1].skipAutomaticPause,true);assert.equal(calls[1].evaluateAutomaticPauses,undefined);
});
test('a rendering failure does not prevent the independent evaluation',async()=>{
  const finish=source.indexOf('    let googleAdsAutoUpdater=',start),accepted=[],notices=[];
  const context=vm.createContext({state:{googleAdsSourceMode:'api',totalsMode:'consolidated'},overviewAutomaticPauseEvaluationPending:false,lastAutomaticCaptureCorrelation:'test',recordCaptureTiming(){},prepareOverviewTableSnapshot:async()=>({rows:[]}),ensureOverviewController:()=>({evaluateAutomaticPauseSnapshot:snapshot=>accepted.push(snapshot)}),queueCoordinatedPauseEvaluation:()=>context.request(),renderTotals:()=>{throw Error('render failed')},performance:{now:()=>0},console:{error(){}},toast:message=>notices.push(message)});
  vm.runInContext(source.slice(start,finish)+';globalThis.request=requestIndependentAutomaticPauseEvaluation;globalThis.refresh=refreshOverviewAfterGoogleAdsCapture;globalThis.pending=()=>independentPauseProjectionPromise;',context);
  context.refresh({evaluateAutomaticPauses:true});await context.pending();assert.equal(accepted.length,1);assert.equal(notices.length,1);
});
test('focused capture defers the visual refresh but still requests pause evaluation',()=>{
  const begin=source.indexOf('    function refreshOverviewAfterGoogleAdsCapture('),finish=source.indexOf('    let googleAdsAutoUpdater=',begin),calls=[];
  const context=vm.createContext({state:{googleAdsSourceMode:'api',totalsMode:'consolidated'},overviewAutomaticPauseEvaluationPending:false,queueCoordinatedPauseEvaluation:()=>calls.push('pause'),markLocalCaptureVisualPending:()=>calls.push('deferred'),renderTotals:()=>calls.push('render'),performance:{now:()=>0},console,toast(){}});
  vm.runInContext(source.slice(begin,finish)+';globalThis.refresh=refreshOverviewAfterGoogleAdsCapture;',context);
  context.refresh({evaluateAutomaticPauses:true,deferVisual:true});assert.deepEqual(calls,['pause','deferred']);
});
