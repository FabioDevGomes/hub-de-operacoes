import test from 'node:test';
import assert from 'node:assert/strict';
import { organicEntryAvailable, resolveOrganicDelivery } from '../src/campaign-delivery/organico-domain.mjs';
test('entrada exige conclusão inequívoca', () => {
  assert.equal(organicEntryAvailable({complete:true}, false), true);
  for (const p of [null, {complete:false}, {complete:true, ambiguous:true}, {complete:true, expansionBlocked:true}]) assert.equal(organicEntryAvailable(p, false), false);
  assert.equal(organicEntryAvailable({complete:true}, true), false);
});
test('resolve somente a entrega exata e ativa', () => {
  const rows = [{id:'x',productName:'Produto'}, {id:'y',productName:'Outro'}];
  assert.equal(resolveOrganicDelivery('x', rows), rows[0]);
  assert.equal(resolveOrganicDelivery('z', rows), null);
  assert.equal(resolveOrganicDelivery('', rows), null);
  assert.equal(resolveOrganicDelivery('x', [...rows, rows[0]]), null);
  assert.equal(resolveOrganicDelivery('x', [{...rows[0],removedAtUtc:'hoje'}]), null);
});
