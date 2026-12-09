import test from 'node:test';
import assert from 'node:assert/strict';
import { campaignTitleWithBatch } from '../src/product-diary/batch-label.mjs';

const campaign = (number, id, product = 'HomePro Portable Vacuum') => ({ managerCustomerId: '1234567890', customerId: '2345678901', campaignId: String(id), campaignName: `28/11 - ${product} ${number} (GM-BB-US) 70% - U$ 55.00` });
const first = campaign('01', 1), second = campaign('17', 2), third = campaign('18', 3);
const batch = (id, date, ...campaigns) => ({ id, createdAt: date, campaigns });
const batches = [batch('b', '2026-11-28T00:00:00Z', second), batch('a', '2026-11-27T00:00:00Z', first), batch('c', '2026-11-29T00:00:00Z', third)];

test('identifica apenas segundo lote em diante, em ordem cronológica', () => {
  assert.equal(campaignTitleWithBatch(first.campaignName, first, batches), first.campaignName);
  assert.equal(campaignTitleWithBatch(second.campaignName, second, batches), second.campaignName.replace(' 17 (', ' L2 17 ('));
  assert.equal(campaignTitleWithBatch(third.campaignName, third, batches), third.campaignName.replace(' 18 (', ' L3 18 ('));
});

test('não identifica campanhas sem vínculo inequívoco nem lotes ambíguos', () => {
  assert.equal(campaignTitleWithBatch(second.campaignName, {...second, customerId: '9999999999'}, batches), second.campaignName);
  assert.equal(campaignTitleWithBatch(second.campaignName, second, [...batches, batch('d', '2026-11-30T00:00:00Z', second)]), second.campaignName);
  assert.equal(campaignTitleWithBatch(second.campaignName, second, [batches[0], {...batches[1], createdAt: batches[0].createdAt}]), second.campaignName);
  assert.equal(campaignTitleWithBatch(second.campaignName, second, [batches[1], batch('mixed', '2026-11-28T00:00:00Z', second, campaign('03', 4, 'Outro'))]), second.campaignName);
});
