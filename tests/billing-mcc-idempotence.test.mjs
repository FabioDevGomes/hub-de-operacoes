import test from 'node:test';
import assert from 'node:assert/strict';
import { upsertMccConversionSalesToTransaction } from '../src/billing/billing-storage.mjs';

function makeTransaction() {
  const rows = new Map(), audit = [], changes = [];
  const sales = {
    get(id) { const request = {}; queueMicrotask(() => { request.result = rows.get(id); request.onsuccess(); }); return request; },
    add(row) { assert.ok(!rows.has(row.sale_id)); rows.set(row.sale_id, structuredClone(row)); },
    put(row) { rows.set(row.sale_id, structuredClone(row)); },
  };
  return { rows, audit, changes, transaction: { objectStore: name => name === 'billing_sales' ? sales : { add: item => audit.push(structuredClone(item)) }, abort() { throw new Error('transação abortada'); } } };
}

const capture = { sale_id:'mcc-conversion:example:2026-09-23', sale_date:'2026-09-23', product:'Produto teste', platform:'Google Ads MCC', account:'3248', value_brl:80, payment_status:'pending', confirmation_status:'provisional', confirmation_source:'MCC D0', campaign_id:'example', conversion_count:1, source:'mcc_conversion_aggregate', source_ref:'example|2026-09-23', source_period:'d0', active:true, notes:'D0 agregado' };
async function send(context, value, now) {
  upsertMccConversionSalesToTransaction(context.transaction, [value], { now, sourceMode:'manifest', onChanged:change => context.changes.push(change) });
  await new Promise(resolve => setImmediate(resolve));
}

test('capturas MCC repetidas preservam uma venda e não geram auditoria ou atualização', async () => {
  const context = makeTransaction();
  await send(context, capture, '2026-11-29T12:00:00.000Z');
  const first = structuredClone(context.rows.get(capture.sale_id));
  await send(context, capture, '2026-11-29T12:01:00.000Z');
  await send(context, capture, '2026-11-29T12:02:00.000Z');
  assert.equal(context.rows.size, 1);
  assert.equal(context.audit.length, 1);
  assert.equal(context.changes.length, 1);
  assert.deepEqual(context.rows.get(capture.sale_id), first);
  await send(context, { ...capture, value_brl:100 }, '2026-11-29T12:03:00.000Z');
  assert.equal(context.rows.size, 1);
  assert.equal(context.audit.length, 2);
  assert.equal(context.rows.get(capture.sale_id).value_brl, 100);
  assert.deepEqual(context.audit[1].changes.map(change => change.field), ['value_brl']);
  await send(context, { ...capture, value_brl:100, source_overrides:['notes'] }, '2026-11-29T12:04:00.000Z');
  assert.equal(context.audit.length, 3, 'uma alteração real de lista deve ser auditada');
  assert.deepEqual(context.audit[2].changes.map(change => change.field), ['source_overrides']);
});

test('agregado vinculado preserva vínculos e registra correções reais uma única vez', async () => {
  const context = makeTransaction();
  await send(context, capture, '2026-11-29T12:00:00.000Z');
  const original = context.rows.get(capture.sale_id);
  context.rows.set(capture.sale_id, { ...original, mcc_linked_sale_ids:['sale-linked'], conversion_count:0, active:false, confirmation_status:'represented_by_billing_sale', confirmation_source:'Venda GuruMedia vinculada', value_brl:null });
  await send(context, capture, '2026-11-29T12:01:00.000Z');
  const after = structuredClone(context.rows.get(capture.sale_id));
  const auditCount = context.audit.length;
  await send(context, capture, '2026-11-29T12:02:00.000Z');
  assert.deepEqual(context.rows.get(capture.sale_id), after);
  assert.deepEqual(after.mcc_linked_sale_ids, ['sale-linked']);
  assert.equal(context.audit.length, auditCount);
  assert.equal(context.rows.size, 1);
});
