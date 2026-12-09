import test from 'node:test';
import assert from 'node:assert/strict';
import {makePresellAgentBackup} from '../src/copy-ficha/presell-agent-backup.mjs';
test('inclui revisões, seleções e tarefas sem incluir outras chaves',()=>{const m=new Map([['hub:presell-agent-review:v1','[]'],['hub:presell-agent-selection:v1:x','{}'],['segredo','privado']]);const storage={length:m.size,key:i=>[...m.keys()][i],getItem:k=>m.get(k)};const b=makePresellAgentBackup(storage,[{id:'a'}],new Date('2026-01-01Z'));assert.deepEqual(Object.keys(b.localStorage),['hub:presell-agent-review:v1','hub:presell-agent-selection:v1:x']);assert.equal(b.deployJobs[0].id,'a');});
test('recusa registros inválidos em vez de gerar backup enganoso',()=>{assert.throws(()=>makePresellAgentBackup({length:1,key:()=> 'hub:presell-agent-review:v1',getItem:()=> '{'},[]));});
