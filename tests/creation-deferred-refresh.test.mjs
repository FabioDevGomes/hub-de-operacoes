import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const html=await readFile(new URL('../src/index.template.html',import.meta.url),'utf8');
const start=html.indexOf('    let baseChannel=null,overviewRemoteAutoCaptureRefreshPending=');
const end=html.indexOf('    function scheduleOverviewRemoteAutoCaptureRefresh()',start);
assert.ok(start>=0&&end>start);
function harness(restore){
  let renders=0;
  const ctx={restoreLocalBase:restore,renderStatus(){renders++},document:{dispatchEvent(){}},CustomEvent:class{},state:{database:{}},publishLatestGoogleAdsImpressionSnapshot(){},$:()=>null};
  vm.createContext(ctx);vm.runInContext(html.slice(start,end)+`;globalThis.mark=()=>overviewRemoteAutoCaptureRefreshPending=true;globalThis.pending=()=>overviewRemoteAutoCaptureRefreshPending;globalThis.sync=syncDeferredCreationBase;`,ctx);
  return {...ctx,get renders(){return renders}};
}
test('avisos são agrupados sem ler a base até a sincronização solicitada',async()=>{
  let calls=0;const h=harness(async()=>{calls++;return true});h.mark();h.mark();assert.equal(calls,0);await h.sync();assert.equal(calls,1);assert.equal(h.pending(),false);assert.equal(h.renders,1);
});
test('aviso durante leitura exige nova leitura e falha preserva pendência',async()=>{
  let calls=0,h;h=harness(async()=>{calls++;if(calls===1)h.mark();return true});h.mark();await h.sync();assert.equal(calls,2);
  const failed=harness(async()=>{throw Error('erro sintético')});failed.mark();await assert.rejects(failed.sync(),/erro sintético/);assert.equal(failed.pending(),true);
});
