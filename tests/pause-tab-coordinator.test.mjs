import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createPauseTabCoordinator} from '../src/overview/pause-tab-coordinator.mjs';

function fixtures() {
  const values = new Map(), held = new Set();
  const storage = {getItem:k=>values.get(k) ?? null, setItem:(k,v)=>values.set(k,v)};
  const locks = {async request(name, options, callback) {
    if (typeof options === 'function') { callback=options; options={}; }
    if (held.has(name) && options.ifAvailable) return callback(null);
    while (held.has(name)) await new Promise(resolve=>setTimeout(resolve, 1));
    held.add(name);
    try { return await callback({name}); } finally { held.delete(name); }
  }};
  return {storage, locks};
}

test('a segunda aba não assume enquanto a avaliação está em andamento', async () => {
  const env=fixtures(), calls=[]; let finish;
  const first=createPauseTabCoordinator({...env,eligible:()=>true,execute:async id=>{calls.push(id);await new Promise(resolve=>{finish=resolve})}});
  const second=createPauseTabCoordinator({...env,eligible:()=>true,execute:async id=>calls.push(id)});
  const running=first.request('capture-1');
  while(!finish) await new Promise(resolve=>setTimeout(resolve,1));
  await second.drain(); assert.deepEqual(calls,['capture-1']);
  finish(); await running; await second.drain(); assert.deepEqual(calls,['capture-1']);
});

test('captura aguarda aba elegível e falha não dispara repetição automática', async () => {
  const env=fixtures(), notices=[], calls=[];
  const outside=createPauseTabCoordinator({...env,eligible:()=>false,execute:async()=>assert.fail('aba não elegível')});
  await outside.request('capture-2');
  const eligible=createPauseTabCoordinator({...env,eligible:()=>true,execute:async id=>{calls.push(id);throw Error('resultado desconhecido')},notify:msg=>notices.push(msg)});
  await assert.rejects(eligible.drain()); await eligible.drain();
  assert.deepEqual(calls,['capture-2']); assert.equal(notices.length,1);
});

test('captura posterior aguarda a conclusão e passa para outra aba elegível', async () => {
  const env=fixtures(), calls=[];let finish;
  const first=createPauseTabCoordinator({...env,eligible:()=>true,execute:async id=>{calls.push(id);await new Promise(resolve=>{finish=resolve})}});
  const second=createPauseTabCoordinator({...env,eligible:()=>true,execute:async id=>calls.push(id)});
  const running=first.request('first');while(!finish)await new Promise(resolve=>setTimeout(resolve,1));
  await second.request('second');assert.deepEqual(calls,['first']);
  finish();await running;await second.drain();assert.deepEqual(calls,['first','second']);
});

test('sem Web Locks a solicitação falha sem tentar executar', async () => {
  const {storage}=fixtures();let called=false;
  const coordinator=createPauseTabCoordinator({storage,locks:null,eligible:()=>true,execute:async()=>{called=true}});
  await assert.rejects(coordinator.request('capture'),/Coordenação de pausas indisponível/);
  assert.equal(called,false);
});

test('recupera avaliação interrompida antes de qualquer solicitação de pausa', async () => {
  const env=fixtures(),calls=[];
  env.storage.setItem('hub:auto-pause:tab-coordinator:v1',JSON.stringify({running:'interrupted',pending:null,phase:'preflight'}));
  const c=createPauseTabCoordinator({...env,eligible:()=>true,execute:async id=>calls.push(id)});
  await c.drain();assert.deepEqual(calls,['interrupted']);
  const saved=JSON.parse(env.storage.getItem('hub:auto-pause:tab-coordinator:v1'));
  assert.equal(saved.completed,'interrupted');assert.equal(saved.interruptedBeforeMutation,'interrupted');assert.equal(saved.running,null);
});

test('interrupção após intenção de pausa não é reexecutada', async () => {
  const env=fixtures(),calls=[],notices=[];
  env.storage.setItem('hub:auto-pause:tab-coordinator:v1',JSON.stringify({running:'uncertain',pending:'new',phase:'mutation'}));
  const c=createPauseTabCoordinator({...env,eligible:()=>true,execute:async id=>calls.push(id),notify:m=>notices.push(m)});
  await c.drain();assert.deepEqual(calls,[]);assert.equal(notices.length,1);
});

test('marca a intenção antes da chamada externa e falha impede sua execução', async () => {
  const env=fixtures(),calls=[];
  const c=createPauseTabCoordinator({...env,eligible:()=>true,execute:async (_id,{markMutation})=>{await markMutation();calls.push('external');assert.equal(JSON.parse(env.storage.getItem('hub:auto-pause:tab-coordinator:v1')).phase,'mutation')}});
  await c.request('capture');assert.deepEqual(calls,['external']);
  const original=env.storage.setItem;env.storage.setItem=(key,value)=>{if(JSON.parse(value).phase==='mutation')throw Error('storage failure');original(key,value)};
  await assert.rejects(c.request('next'),/storage failure/);assert.deepEqual(calls,['external']);
});
