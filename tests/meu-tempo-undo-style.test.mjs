import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');

test('Meu Tempo keeps the Save day action connected to storage', async () => {
  const view = await read('src/meu-tempo/meu-tempo-view.mjs');
  assert.ok(!view.includes('await Storage.undoLast(selectedDate)'));
  assert.match(view, /button\('Salvar dia','id="saveDay"'/);
  assert.match(view, /root\.querySelector\('#saveDay'\)\.onclick=\(\)=>runDailyAction\(async\(\)=>\{[^\n]*await Storage\.saveDay\(/);
});
