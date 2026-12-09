import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const read=path=>readFile(new URL('../'+path,import.meta.url),'utf8');

test('test-limit details reserve space above the displayed value',async()=>{
  const css=await read('src/overview/overview.css');
  assert.match(css,/td\[data-column="limit"\]:has\(\.test-budget-detail\) \.test-budget-value\{[^}]*padding-top:\s*[1-9]/);
  assert.equal(css,await read('dist/overview/overview.css'));
});
