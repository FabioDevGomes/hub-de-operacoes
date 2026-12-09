import test from 'node:test';
import assert from 'node:assert/strict';
import { queueAgentDeployJob } from '../src/copy-ficha/presell-agent-queue.mjs';

const page = { ready: true, accountId: '1234567890', hpanelDomain: 'example.com', publicUrl: 'https://produto.example.com', sourceDirectory: 'C:/produto/pag01', fingerprint: 'A'.repeat(64) };
function memory(value) { let saved = value; return { getItem: () => saved, setItem: (_key, next) => { saved = next; }, value: () => saved }; }
test('acrescenta o lote sem remover os registros anteriores', () => {
  const previous = Array.from({ length: 35 }, (_, i) => ({ id: `old-${i}`, targets: [] }));
  const storage = memory(JSON.stringify(previous));
  const job = queueAgentDeployJob({ product: 'Produto', campaignDeliveryId: 'entrega', targets: [page] }, { storage, makeId: () => 'new', dispatch: () => {} });
  const saved = JSON.parse(storage.value());
  assert.deepEqual(saved.slice(0, 35), previous);
  assert.equal(saved.length, 36);
  assert.equal(job.targets[0].pageSourceMode, 'agent');
  assert.equal(job.targets[0].accountId, '1234567890');
  const repeated = queueAgentDeployJob({ product: 'Produto', campaignDeliveryId: 'entrega', targets: [page] }, { storage, makeId: () => 'new', dispatch: () => {} });
  assert.equal(repeated.id, job.id);
  assert.equal(JSON.parse(storage.value()).length, 36);
  assert.throws(() => queueAgentDeployJob({ product: 'Outro', campaignDeliveryId: 'entrega', targets: [page] }, { storage, makeId: () => 'new' }));
});
test('recusa histórico inválido e contas duplicadas sem gravar', () => {
  const broken = memory('{');
  assert.throws(() => queueAgentDeployJob({ product: 'P', campaignDeliveryId: 'e', targets: [page] }, { storage: broken, makeId: () => 'new' }));
  assert.equal(broken.value(), '{');
  const storage = memory('[]');
  assert.throws(() => queueAgentDeployJob({ product: 'P', campaignDeliveryId: 'e', targets: [page, page] }, { storage, makeId: () => 'new' }));
  assert.equal(storage.value(), '[]');
});
