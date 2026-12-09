import test from 'node:test';
import assert from 'node:assert/strict';
import { orderAgentReviewVersions } from '../src/copy-ficha/presell-agent-progress.mjs';
test('seleciona a preparação mais recente da entrega mesmo com registros fora de ordem', () => {
  const records = [{id:'nova',campaignDeliveryId:'a',createdAtUtc:'2026-11-26T13:00:00Z'}, {id:'outra',campaignDeliveryId:'b',createdAtUtc:'2026-11-27T13:00:00Z'}, {id:'antiga',campaignDeliveryId:'a',createdAtUtc:'2026-11-26T12:00:00Z'}];
  assert.deepEqual(orderAgentReviewVersions(records,'a').map(x=>x.id), ['antiga','nova']);
  assert.equal(records[0].id,'nova');
});
test('preserva a ordem original de versões com a mesma data', () => {
  const records=[{id:'a',campaignDeliveryId:'x'}, {id:'b',campaignDeliveryId:'x'}];
  assert.deepEqual(orderAgentReviewVersions(records,'x').map(x=>x.id),['a','b']);
  assert.deepEqual(orderAgentReviewVersions(records,'outra'),[]);
});
