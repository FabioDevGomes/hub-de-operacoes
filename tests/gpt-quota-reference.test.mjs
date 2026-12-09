import {test} from 'node:test';
import assert from 'node:assert/strict';
import {quotaTarget,parseBrazilianDateTime} from '../src/gpt-quota-reference.mjs';
test('interpreta data brasileira e rejeita datas inexistentes',()=>{assert.equal(parseBrazilianDateTime('01/12/2026','12:33'),new Date(2026,11,1,12,33).getTime());assert.ok(Number.isNaN(parseBrazilianDateTime('31/02/2026','12:33')));assert.ok(Number.isNaN(parseBrazilianDateTime('12/01/2026','25:00')))});
test('meta muda no horário configurado e reinicia após sete dias',()=>{
  const start=Date.parse('2026-11-30T15:00:00Z'),day=86400000;
  assert.equal(quotaTarget(start,start).remaining,86);
  assert.equal(quotaTarget(start,start+day-1).remaining,86);
  assert.equal(quotaTarget(start,start+day).remaining,71);
  assert.equal(quotaTarget(start,start+6*day).remaining,0);
  assert.equal(quotaTarget(start,start+7*day).remaining,86);
  assert.equal(quotaTarget(start,start-1),null);
});
