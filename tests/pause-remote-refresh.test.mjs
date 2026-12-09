import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const code=readFileSync(new URL('../src/overview/pause-remote-refresh.js',import.meta.url),'utf8');
function fixture(refresh){
  const timers=new Map();let next=0,errors=0;
  const context=vm.createContext({setTimeout,clearTimeout});vm.runInContext(code,context);
  const controller=context.HubPauseRemoteRefresh.create({refresh,onError:()=>errors++,setTimer:fn=>(timers.set(++next,fn),next),clearTimer:id=>timers.delete(id)});
  return{controller,get errors(){return errors},async tick(){const tasks=[...timers.values()];timers.clear();for(const fn of tasks)fn();await new Promise(resolve=>setImmediate(resolve))}};
}
test('dois avisos da pausa preservam ambos os efeitos em uma leitura',async()=>{
  const calls=[],f=fixture(flags=>calls.push({...flags}));assert.equal(f.controller.mark('pause-1','diary-observation-updated'),true);assert.equal(f.controller.mark('pause-1','google-ads-pause-history-updated'),true);await f.tick();assert.deepEqual(calls,[{diary:true,history:true}]);assert.equal(f.controller.pending,false);
});
test('novos avisos durante leitura provocam outra leitura depois dela',async()=>{
  let release;const first=new Promise(resolve=>release=resolve),calls=[],f=fixture(async flags=>{calls.push({...flags});if(calls.length===1)await first});
  f.controller.mark('a','diary-observation-updated');await f.tick();f.controller.mark('b','google-ads-pause-history-updated');assert.equal(calls.length,1);release();await new Promise(resolve=>setImmediate(resolve));await f.tick();assert.deepEqual(calls,[{diary:true,history:false},{diary:false,history:true}]);assert.equal(f.controller.pending,false);
});
test('falha preserva efeitos e tenta novamente',async()=>{
  let attempts=0;const calls=[],f=fixture(flags=>{calls.push({...flags});if(++attempts===1)throw Error('falha')});f.controller.mark('a','diary-observation-updated');f.controller.mark('a','google-ads-pause-history-updated');await f.tick();assert.equal(f.errors,1);assert.equal(f.controller.pending,true);await f.tick();assert.deepEqual(calls,[{diary:true,history:true},{diary:true,history:true}]);assert.equal(f.controller.pending,false);
});
test('avisos legados e outros eventos seguem fluxo anterior',()=>{const f=fixture(()=>{});assert.equal(f.controller.mark(undefined,'diary-observation-updated'),false);assert.equal(f.controller.mark('x','google-ads-campaign-status-updated'),false);assert.equal(f.controller.pending,false)});
test('produtores mantêm os avisos legados e correlacionam somente pausas confirmadas',()=>{
  const html=readFileSync(new URL('../src/index.template.html',import.meta.url),'utf8');for(const name of ['recordAutomaticPauseInDiary','recordObservedAutomaticPause']){const line=html.split('\n').find(x=>x.includes('async function '+name+'('));assert.match(line,/type:'diary-observation-updated',pauseUpdateId/);assert.match(line,/type:'google-ads-pause-history-updated',pauseUpdateId/)}assert.match(html,/pauseRemoteRefresh\.mark\(event\.data\?\.pauseUpdateId,event\.data\?\.type\)/);assert.match(html,/pause-remote-refresh\.js\?v=1/);
});
test('adaptador aplica tela, cards e histórico após uma leitura local',async()=>{
  const html=readFileSync(new URL('../src/index.template.html',import.meta.url),'utf8'),line=html.split('\n').find(x=>x.includes('const pauseRemoteRefresh=HubPauseRemoteRefresh.create('));assert.ok(line);let options,reads=0,renders=0,cards=0,history=0;
  const context=vm.createContext({HubPauseRemoteRefresh:{create:value=>(options=value,{})},performance,recordOverviewRemoteRefresh(){},restoreLocalBase:async input=>{reads++;assert.equal(input.persist,false);return true},renderAfterRemoteBaseUpdate:()=>renders++,renderStatus(){},overviewController:{refreshCards:()=>cards++},document:{dispatchEvent:event=>{assert.equal(event.type,'google-ads-capture-history-updated');history++}},CustomEvent:class{constructor(type,init){this.type=type;this.detail=init.detail}},state:{database:{google_ads_api_change_history:[]}},toast(){}});
  vm.runInContext(line,context);await options.refresh({diary:true,history:true});assert.deepEqual([reads,renders,cards,history],[1,1,1,1]);
});
