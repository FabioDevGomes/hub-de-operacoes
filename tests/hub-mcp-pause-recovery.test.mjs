import test from 'node:test';
import assert from 'node:assert/strict';
import {PAUSE_COORDINATION_KEY as KEY, pauseCoordinationState, recoverInterruptedPause} from '../src/hub-mcp/pause-recovery.mjs';

function fixture(state, {busy=false, failWrite=false}={}) {
  let raw=JSON.stringify(state), writes=0;
  return {storage:{getItem:()=>raw,setItem:(_key,value)=>{if(failWrite)throw Error('quota'); raw=value;writes++}}, locks:{request:async(_name,options,callback)=>{if(typeof options==='function')return options({});return callback(busy?null:{})}}, value:()=>JSON.parse(raw), writes:()=>writes};
}
test('recupera somente fase prévia e preserva o estado anterior',async()=>{
  for(const phase of ['preflight','failed']) {
    const f=fixture({running:'old',phase,pending:null,completed:'previous',other:'preservado'});
    const result=await recoverInterruptedPause(f,{evaluation_id:'old'});
    assert.equal(result.recovered,true);assert.equal(f.value().running,null);assert.equal(f.value().pending,null);
    assert.deepEqual(f.value().recoveryHistory[0].previous,{running:'old',phase,pending:null,completed:'previous',other:'preservado'});
    assert.equal(f.writes(),1);assert.equal(pauseCoordinationState(f.storage).running,null);
  }
});
test('recusa execução ativa, identidade divergente e solicitação de pausa incerta',async()=>{
  for(const [state,options,args] of [
    [{running:'old',phase:'preflight'},{busy:true},{evaluation_id:'old'}],
    [{running:'new',phase:'preflight'},{},{evaluation_id:'old'}],
    [{running:'old',phase:'mutation'},{},{evaluation_id:'old'}],
    [{running:'old',phase:'preflight',pending:'next'},{},{evaluation_id:'old'}],
    [{running:'old'},{},{evaluation_id:'old'}],
    [{running:'old',phase:'preflight'},{},{evaluation_id:'old',force:true}],
  ]) { const f=fixture(state,options);await assert.rejects(recoverInterruptedPause(f,args));assert.equal(f.writes(),0);assert.deepEqual(f.value(),state); }
});
test('falha de armazenamento não declara recuperação',async()=>{
  const f=fixture({running:'old',phase:'failed'},{failWrite:true});
  await assert.rejects(recoverInterruptedPause(f,{evaluation_id:'old'}),/quota/);assert.equal(f.value().running,'old');assert.equal(KEY,'hub:auto-pause:tab-coordinator:v1');
});
test('encerra registro legado sem reexecutar e guarda integralmente o estado anterior',async()=>{
  const previous={running:'legacy',pending:null,completed:'prior',other:{keep:true}};
  const f=fixture(previous);const result=await recoverInterruptedPause(f,{evaluation_id:'legacy',retire_unknown:true});
  assert.equal(result.phase,'retired-unknown');assert.equal(f.value().running,null);assert.equal(f.value().pending,null);
  assert.equal(f.value().recoveryHistory[0].outcome,'unknown-not-replayed');assert.deepEqual(f.value().recoveryHistory[0].previous,previous);
});
test('encerramento legado recusa lock ocupado, estado divergente, pendência e fases identificadas',async()=>{
  for(const [state,options,id] of [[{running:'old'},{busy:true},'old'],[{running:'other'},{},'old'],[{running:'old',pending:'next'},{},'old'],[{running:'old',phase:'mutation'},{},'old'],[{running:'old',phase:'preflight'},{},'old']]){
    const f=fixture(state,options);await assert.rejects(recoverInterruptedPause(f,{evaluation_id:id,retire_unknown:true}));assert.deepEqual(f.value(),state);assert.equal(f.writes(),0);
  }
});
test('em quota cheia, arquiva antes de gravar um estado menor sem perder campos',async()=>{
 const state={running:'legacy-id-123456789012345678901234567890',pending:null,completed:'previous',other:'kept'},f=fixture(state);let saved,attempts=0;const set=f.storage.setItem;
 f.storage.setItem=(k,v)=>{attempts++;if(attempts===1)throw Object.assign(new Error('quota'),{name:'QuotaExceededError'});assert.ok(saved);assert.ok(v.length<JSON.stringify(state).length);set(k,v)};
 const result=await recoverInterruptedPause({...f,archive:async entry=>{saved=entry}},{evaluation_id:state.running,retire_unknown:true});
 assert.equal(result.archiveLocation,'indexeddb');assert.deepEqual(saved.previous,state);assert.deepEqual(f.value(),{...state,running:null});
});
test('falha de arquivo preserva bloqueio ao faltar espaço',async()=>{
 const state={running:'legacy',pending:null},f=fixture(state);f.storage.setItem=()=>{throw Object.assign(new Error('quota'),{name:'QuotaExceededError'})};
 await assert.rejects(recoverInterruptedPause({...f,archive:async()=>{throw Error('arquivo indisponível')}},{evaluation_id:'legacy',retire_unknown:true}),/arquivo indisponível/);assert.deepEqual(f.value(),state);
});
