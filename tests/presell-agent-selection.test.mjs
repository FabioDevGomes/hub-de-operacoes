import test from 'node:test';
import assert from 'node:assert/strict';
import { readAgentSelection, writeAgentSelection } from '../src/copy-ficha/presell-agent-selection.mjs';
function storage() { const map=new Map(); return { getItem:key=>map.get(key)??null, setItem:(key,value)=>map.set(key,value) }; }
test('mantém seleção por entrega e por MCC', () => {
  const s=storage();
  writeAgentSelection('entrega-1',{managerId:'1111111111',accounts:[{accountId:'1234567890',selected:true,url:'https://produto.example.com'}]},s);
  writeAgentSelection('entrega-1',{managerId:'2222222222',accounts:[{accountId:'1234567891',selected:false,url:''}]},s);
  assert.equal(readAgentSelection('entrega-1',s).byManager['1111111111'][0].selected,true);
  assert.equal(readAgentSelection('entrega-2',s).managerId,'');
});
test('preserva conteúdo inválido ou contas duplicadas sem gravar', () => {
  const s=storage(); s.setItem('hub:presell-agent-selection:v1:entrega','{');
  assert.throws(()=>writeAgentSelection('entrega',{managerId:'',accounts:[]},s));
  assert.equal(s.getItem('hub:presell-agent-selection:v1:entrega'),'{');
  assert.throws(()=>writeAgentSelection('outra',{managerId:'1111111111',accounts:[{accountId:'1234567890'},{accountId:'1234567890'}]},s));
  assert.equal(s.getItem('hub:presell-agent-selection:v1:outra'),null);
});
