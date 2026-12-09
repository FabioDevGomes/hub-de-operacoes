import test from 'node:test';
import assert from 'node:assert/strict';
import {createLifecycleStore} from '../src/campaign-delivery/lifecycle-store.mjs';

function memory() {const m=new Map();return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,v)};}
test('situação local não é presumida, preserva histórico e protege abas antigas',async()=>{
  const storage=memory(), a=createLifecycleStore({storage,now:()=> '2026-11-28T12:00:00.000Z'}), b=createLifecycleStore({storage});
  const first=await a.read('delivery-1'), stale=await b.read('delivery-1'); assert.deepEqual(first.history,[]);
  const saved=await a.save(first,'monitoring'); assert.equal(saved.history[0].status,'monitoring');
  await assert.rejects(()=>b.save(stale,'closed'),/outra aba/);
  const next=await a.save(await a.read('delivery-1'),'paused'); assert.deepEqual(next.history.map(x=>x.status),['monitoring','paused']);
  assert.deepEqual((await a.read('delivery-1')).history,next.history);
});
test('não substitui registro inválido nem aceita situação desconhecida',async()=>{
  const storage=memory(), s=createLifecycleStore({storage}), key='hub:campaign-delivery:lifecycle:v1:delivery-1';
  const old=await s.read('delivery-1'); await assert.rejects(()=>s.save(old,'random'),/válida/);
  storage.setItem(key,'incompatível'); await assert.rejects(()=>s.read('delivery-1'),/preservados/); assert.equal(storage.getItem(key),'incompatível');
});
test('central usa revisão e valor anterior e não chama Google Ads',async()=>{
  let revision=1, raw=null; const calls=[];
  const fetchImpl=async(url,opts)=>{const body=JSON.parse(opts.body); calls.push({url,body});
    if(url.endsWith('/read'))return {ok:true,json:async()=>({revision,results:[{revision,state:raw===null?'absent':'present',...(raw===null?{}:{value:raw})},{revision,state:'present',value:{id:'delivery-1'}}]})};
    const input=body.operations[0].input;
    if(body.expectedRevision!==revision || (raw===null?input.expectedState!=='absent':input.expectedValue!==raw))return {ok:false,status:409};
    raw=input.value; revision++; return {ok:true,json:async()=>({revision,results:[{revision}]})};};
  const store=createLifecycleStore({central:true,fetchImpl}), original=await store.read('delivery-1'), stale=await store.read('delivery-1');
  await store.save(original,'monitoring'); await assert.rejects(()=>store.save(stale,'closed'),/outra aba/);
  assert.equal((await store.read('delivery-1')).history.at(-1).status,'monitoring');
  assert.ok(calls.every(c=>c.url.startsWith('/central/transaction')));
});

test('transação central real em memória preserva histórico e bloqueia revisão antiga', async()=> {
  const {DatabaseSync}=await import('node:sqlite');
  const {createExperimentalLocalStorage}=await import('../scripts/central-isolada/armazenamento-local-central-experimental.mjs');
  const {createCentralTransaction}=await import('../scripts/central-isolada/transacao-central-experimental.mjs');
  const db=new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE state(id INTEGER,version INTEGER,value TEXT); INSERT INTO state VALUES(1,1,'[{"id":"delivery-1"}]'); CREATE TABLE local_storage(key TEXT,value TEXT); CREATE TABLE local_storage_history(key TEXT,revision INTEGER,previous_present INTEGER,previous_value TEXT,next_value TEXT);`);
  try {
    const local=createExperimentalLocalStorage(db), indexed={putInTransaction(){},getInTransaction(){},scanInTransaction(){}};
    const tx=createCentralTransaction(db,{local,indexed});
    const fetchImpl=async(url,options)=>{try {const body=JSON.parse(options.body), value=url.endsWith('/read')?tx.read(body):tx.commit(body);return {ok:true,json:async()=>value};} catch(error){return {ok:false,status:error.code==='VERSION_CONFLICT'?409:500};}};
    const a=createLifecycleStore({central:true,fetchImpl}), b=createLifecycleStore({central:true,fetchImpl});
    const first=await a.read('delivery-1'), stale=await b.read('delivery-1');
    await a.save(first,'monitoring'); await assert.rejects(()=>b.save(stale,'closed'),/outra aba/);
    await a.save(await a.read('delivery-1'),'paused');
    assert.deepEqual((await b.read('delivery-1')).history.map(x=>x.status),['monitoring','paused']);
    assert.equal(db.prepare('SELECT count(*) AS n FROM local_storage_history').get().n,2);
    assert.equal(JSON.parse(db.prepare('SELECT value FROM state WHERE id=1').get().value)[0].id,'delivery-1');
  } finally {db.close()}
});
