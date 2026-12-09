import test from 'node:test';
import assert from 'node:assert/strict';
import { createFichaDraftLabBridge } from '../src/copy-ficha/ficha-central-lab.mjs';
import { draftStorageKey } from '../src/copy-ficha/copy-ficha-draft.mjs';
import { presellVersionScope } from '../src/copy-ficha/presell-type.mjs';

test('rascunhos centrais de pop-up e robusta ficam isolados na mesma entrega', async () => {
  const id = 'delivery-123';
  const popupKey = draftStorageKey(id);
  const robustKey = draftStorageKey(presellVersionScope(id, 'robusta'));
  const values = new Map([[popupKey, JSON.stringify({title:'popup existente'})]]);
  let revision = 1;
  const request = async (path, {operations}) => {
    if (path === '/transaction/read') return {revision, results: operations.map(op => {
      if (op.type === 'delivery_get') return {revision, state:'present', value:{id}};
      if (op.type === 'local_list') return {revision, records:[], nextOffset:null};
      return {revision, state:values.has(op.input.key)?'present':'absent', ...(values.has(op.input.key)?{value:values.get(op.input.key)}:{})};
    })};
    assert.equal(path, '/transaction');
    for (const op of operations) values.set(op.input.key, op.input.value);
    return {revision:++revision};
  };
  const bridge = createFichaDraftLabBridge({request});
  await bridge.open(id, {presellType:'robusta'});
  assert.equal(bridge.getDelivery(id).id, id);
  assert.equal(bridge.storage.getItem(robustKey), null);
  bridge.storage.setItem(robustKey, JSON.stringify({title:'robusta'}));
  await bridge.flush();
  assert.deepEqual(JSON.parse(values.get(popupKey)), {title:'popup existente'});
  assert.deepEqual(JSON.parse(values.get(robustKey)), {title:'robusta'});
  await bridge.open(id);
  assert.deepEqual(JSON.parse(bridge.storage.getItem(popupKey)), {title:'popup existente'});
});
