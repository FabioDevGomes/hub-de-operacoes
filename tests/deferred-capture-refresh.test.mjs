import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const context=vm.createContext({window:{}});
vm.runInContext(await readFile(new URL('../src/overview/deferred-capture-refresh.js',import.meta.url),'utf8'),context);
const {create}=context.window.HubDeferredCaptureRefresh;
test('focused tab defers and coalesces notifications until it loses focus',async()=>{
  let focused=true,reads=0,notices=0;const c=create({isFocused:()=>focused,refresh:async()=>{reads++},showNotice:()=>{notices++}});
  c.mark();c.mark();assert.equal(reads,0);assert.equal(c.isPending(),true);assert.equal(notices,2);
  focused=false;await c.flush();assert.equal(reads,1);assert.equal(c.isPending(),false);
});
test('a capture during refresh is read again, and failure preserves pending work',async()=>{
  let release,reads=0;const c=create({isFocused:()=>false,refresh:()=>{reads++;return reads===1?new Promise(resolve=>{release=resolve}):Promise.resolve()},showNotice(){}});
  c.mark();c.mark();release();await new Promise(resolve=>setImmediate(resolve));assert.equal(reads,2);assert.equal(c.isPending(),false);
  let errors=0;const failed=create({isFocused:()=>false,refresh:async()=>{throw Error('failed')},showNotice(){},onError:()=>{errors++}});failed.mark();await new Promise(resolve=>setImmediate(resolve));assert.equal(failed.isPending(),true);assert.equal(errors,1);
});

test('a failed background refresh shows a persistent notice and remains retryable',async()=>{
  let focused=false,release,reads=0,notices=0,errors=0;
  const c=create({isFocused:()=>focused,showNotice:()=>{notices++},onError:()=>{errors++},refresh:()=>{reads++;return reads===1?new Promise((_,reject)=>{release=reject}):Promise.resolve()}});
  c.mark();focused=true;release(Object.assign(new Error('refocused'),{code:'capture_refocused'}));
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(c.isPending(),true);assert.equal(notices,1);assert.equal(errors,1);
  focused=false;await c.flush();assert.equal(reads,2);assert.equal(c.isPending(),false);
});
