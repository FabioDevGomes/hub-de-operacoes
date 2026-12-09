import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('../src/overview/bulk-performance-diagnostics.js',import.meta.url),'utf8');
function start(search,channels){
  const elements=[];
  class BroadcastChannel{constructor(){channels.push(this)}postMessage(data){for(const channel of channels)if(channel!==this)channel.onmessage?.({data})}}
  const document={readyState:'loading',visibilityState:'visible',addEventListener(){},createElement(){const element={style:{},append(){},click(){}};elements.push(element);return element},body:{append(){}}};
  const window={location:{search}},ctx={window,document,URLSearchParams,BroadcastChannel,Date,Number,Math};vm.runInNewContext(source,ctx);return window;
}
test('diagnóstico é opt-in e envia apenas amostras de tempo entre abas',()=>{
  const channels=[],disabled=start('',channels);assert.equal(disabled.HubBulkPerformanceDiagnostics,undefined);assert.equal(channels.length,0);
  const origin=start('?bulkPerf=1',channels),receiver=start('?view=google-ads&bulkPerf=1',channels);assert.equal(channels.length,2);
  let received;channels[1].onmessage=event=>{received=event.data};origin.HubBulkPerformanceDiagnostics.record('gravar-diario',12.345,{kind:'cpa'});
  assert.equal(received.sample.durationMs,12.35);assert.equal(received.sample.stage,'gravar-diario');assert.equal(received.sample.view,'totals');assert.equal(received.sample.kind,'cpa');assert.ok(receiver.HubBulkPerformanceDiagnostics);
});
