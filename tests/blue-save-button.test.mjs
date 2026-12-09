import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8');

test('save still uses the existing iframe confirmation; no new handler or persistence',async()=>{
  const helper=await read('src/curadoria/glimpse-reference-bar.mjs');
  const shortcut=await read('src/curadoria/glimpse-shortcut.mjs');
  assert.ok(helper.includes("save.className='btn primary'"));
  assert.ok(helper.includes("finishLabel:'Salvar',showSavedFeedback:true"));
  assert.ok(shortcut.includes("mountGlimpseReferenceBar({sheet,frame,panel,backButton:sheet.querySelector('#closeSheet'),trendsPanel})"));
  assert.ok(!shortcut.includes('hub-blue-button'),'presentation does not add another saving action');
});
