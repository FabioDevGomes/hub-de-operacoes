import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanConfirmedAutoPauseCache, AUTO_PAUSE_CACHE_KEY as CACHE, AUTO_PAUSE_RECEIVED_KEY as RECEIVED } from '../src/google-ads/google-ads-auto-pause-cache-cleanup.mjs';
const item = n => ({version:2,generatedAtUtc:`2026-11-${String(n).padStart(2,'0')}T12:00:00Z`,campaigns:[],payload:'x'.repeat(1000)});
function memory(data) { const m=new Map(Object.entries(data)); return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)}; }
test('remove antigos confirmados e preserva recentes, pendentes e datas inválidas',()=>{
  const cache={a:item(1),b:item(2),c:item(3),pending:item(4),bad:{campaigns:[]}};
  const store=memory({[CACHE]:JSON.stringify(cache),[RECEIVED]:JSON.stringify(['a','b','c','bad']),other:'preservado'});
  const result=cleanConfirmedAutoPauseCache(store,{now:Date.parse('2026-11-04T12:00:00Z')});
  assert.equal(result.removed,2); assert.ok(result.characters>2000);
  assert.deepEqual(Object.keys(JSON.parse(store.getItem(CACHE))),['c','pending','bad']); assert.equal(store.getItem('other'),'preservado');
});
test('com sete confirmados conserva dois e não modifica as confirmações',()=>{
  const cache=Object.fromEntries(Array.from({length:7},(_,i)=>[`id${i}`,item(i+1)]));
  const receipts=JSON.stringify(Object.keys(cache),null,2), store=memory({[CACHE]:JSON.stringify(cache),[RECEIVED]:receipts});
  assert.equal(cleanConfirmedAutoPauseCache(store,{now:Date.parse('2026-11-07T12:00:00Z')}).removed,5);
  assert.deepEqual(Object.keys(JSON.parse(store.getItem(CACHE))),['id5','id6']); assert.equal(store.getItem(RECEIVED),receipts);
});
test('sem confirmação legível ou com cache inválido não altera dados',()=>{
  for (const receipts of [undefined,'{','{}','[null]']) {
    const raw=JSON.stringify({a:item(1)}), store=memory({[CACHE]:raw,...(receipts===undefined?{}:{[RECEIVED]:receipts})});
    assert.throws(()=>cleanConfirmedAutoPauseCache(store)); assert.equal(store.getItem(CACHE),raw);
  }
});
test('falha de gravação preserva cache',()=>{
  const raw=JSON.stringify({a:item(1),b:item(2),c:item(3)}), store=memory({[CACHE]:raw,[RECEIVED]:'["a","b","c"]'});
  store.setItem=()=>{throw Error('falha')}; assert.throws(()=>cleanConfirmedAutoPauseCache(store)); assert.equal(store.getItem(CACHE),raw);
});
test('se o cache mudou entre leituras, não sobrescreve outra alteração',()=>{
  const raw=JSON.stringify({a:item(1),b:item(2),c:item(3)}), store=memory({[CACHE]:raw,[RECEIVED]:'["a","b","c"]'}), read=store.getItem;
  let reads=0; store.getItem=k=> k===CACHE && ++reads===2 ? 'mudou' : read(k);
  assert.throws(()=>cleanConfirmedAutoPauseCache(store),/mudaram/); assert.equal(read(CACHE),raw);
});
test('expira até os dois mais recentes depois de 24 horas, conservando pendentes e datas inválidas',()=>{
  const cache={old:item(1),recent:item(3),pending:item(1),bad:{campaigns:[]}};
  const store=memory({[CACHE]:JSON.stringify(cache),[RECEIVED]:JSON.stringify(['old','recent','bad'])});
  const result=cleanConfirmedAutoPauseCache(store,{now:Date.parse('2026-11-03T13:00:00Z')});
  assert.equal(result.removed,1);
  assert.deepEqual(Object.keys(JSON.parse(store.getItem(CACHE))),['recent','pending','bad']);
});
test('na fronteira de 24 horas e no futuro preserva registros confirmados',()=>{
  const store=memory({[CACHE]:JSON.stringify({a:item(1),b:item(2)}),[RECEIVED]:'["a","b"]'});
  assert.equal(cleanConfirmedAutoPauseCache(store,{now:Date.parse('2026-11-02T12:00:00Z')}).removed,0);
});
