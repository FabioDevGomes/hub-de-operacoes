import {test} from 'node:test';
import assert from 'node:assert/strict';
import {syncNotesSaveState} from '../src/meu-tempo/meu-tempo-view.mjs';

test('o botão indica somente diferenças em relação às observações salvas',()=>{
  const field={value:'original'},classes=new Set(),attributes={};
  const button={classList:{toggle(name,on){on?classes.add(name):classes.delete(name)}},setAttribute(name,value){attributes[name]=value}};
  syncNotesSaveState(field,button,'original');assert.equal(classes.size,0);
  field.value='alterado';syncNotesSaveState(field,button,'original');assert.ok(classes.has('time-save-day-pending'));assert.match(attributes['aria-label'],/não salvas/);
  field.value='original';syncNotesSaveState(field,button,'original');assert.equal(classes.size,0);
  field.value='nova edição';syncNotesSaveState(field,button,'alterado');assert.ok(classes.has('time-save-day-pending'));
  syncNotesSaveState(field,button,'nova edição');assert.equal(classes.size,0);assert.equal(attributes['aria-label'],'Salvar dia');
});

test('quebras CRLF e LF equivalentes não sinalizam edição pendente',()=>{
  const field={value:'primeira\nsegunda\n'},classes=new Set(),button={classList:{toggle(name,on){on?classes.add(name):classes.delete(name)}},setAttribute(){}};
  syncNotesSaveState(field,button,'primeira\r\nsegunda\r\n');assert.equal(classes.size,0);
  field.value='primeira\nsegunda';syncNotesSaveState(field,button,'primeira\r\nsegunda\r\n');assert.ok(classes.has('time-save-day-pending'));
});
