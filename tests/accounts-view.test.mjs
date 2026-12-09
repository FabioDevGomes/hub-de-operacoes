import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';

const accountsCss=await readFile(new URL('../src/accounts/accounts.css',import.meta.url),'utf8');

test('matrix container permits horizontal scrolling',()=>{
  assert.match(accountsCss,/\.account-matrix-wrap\{[^}]*overflow-x:auto/);
});
