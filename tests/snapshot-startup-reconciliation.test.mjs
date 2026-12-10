import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source=await readFile(new URL('../src/index.template.html',import.meta.url),'utf8');
const line=source.split(/\r?\n/).find(value=>value.includes('else restoreLocalBase({includeCatalog:true'));
const body=line.slice(line.indexOf('.then(async()=>{')+'.then(async()=>{'.length,line.lastIndexOf('}).catch('));
const AsyncFunction=Object.getPrototypeOf(async function(){}).constructor;
const run=new AsyncFunction('state','publishLatestGoogleAdsImpressionSnapshot','baseLoadNotice','render','HubTestedProductsPerformance',body);
for(const activeView of ['google-ads','totals','product'])test(`inicialização de ${activeView} publica dados sem conferir vendas manuais`,async()=>{
  const events=[];
  await run({activeView,database:{}},()=>events.push('snapshots'),{ready:()=>events.push('ready')},()=>events.push('render'),{measure:(_stage,fn)=>fn()});
  assert.deepEqual(events,['snapshots','ready','render']);
  assert.doesNotMatch(body,/reconcileCancelledManualSalesToBase|salesByIds/);
});
