import test from 'node:test';
import assert from 'node:assert/strict';
import {buildAgentBrief} from '../src/copy-ficha/presell-agent-brief.mjs';
import {readAgentSelection,writeAgentSelection} from '../src/copy-ficha/presell-agent-selection.mjs';

function memory(){const values=new Map();return{getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)}}
test('brief identifica prefixo escolhido e bloqueia início quando ele estiver ausente',()=>{
  const input={product:'Produto',deliveryId:'entrega-1'};
  assert.match(buildAgentBrief(input),/Não inicie a criação da pré-sell antes de receber o prefixo/);
  assert.match(buildAgentBrief({...input,subdomainPrefix:'Vl-Plus'}),/Prefixo do subdomínio escolhido: vl-plus/);
  assert.throws(()=>buildAgentBrief({...input,subdomainPrefix:'vl plus'}),/subdomínio deve conter/);
});
test('prefixo fica separado por entrega e mantém dados anteriores',()=>{
  const storage=memory();
  writeAgentSelection('a',{managerId:'1111111111',accounts:[{accountId:'1234567890',selected:true,url:'https://x.example.com'}],subdomainPrefix:'vl-plus'},storage);
  writeAgentSelection('b',{managerId:'',accounts:[],subdomainPrefix:'outro'},storage);
  writeAgentSelection('a',{managerId:'1111111111',accounts:readAgentSelection('a',storage).byManager['1111111111']},storage);
  assert.equal(readAgentSelection('a',storage).subdomainPrefix,'vl-plus');
  assert.equal(readAgentSelection('a',storage).byManager['1111111111'][0].url,'https://x.example.com');
  assert.equal(readAgentSelection('b',storage).subdomainPrefix,'outro');
});
