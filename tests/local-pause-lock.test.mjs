import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withLocalPauseLock } from '../src/overview/local-pause-lock.mjs';

test('impede duas avaliações locais simultâneas e libera ao concluir', async () => {
  let held = false, release;
  const locks = { request: async (_name, _options, callback) => {
    if (held) return callback(null);
    held = true;
    try { return await callback({}); } finally { held = false; }
  }};
  const first = withLocalPauseLock(locks, () => new Promise(resolve => { release = resolve; }));
  await assert.rejects(withLocalPauseLock(locks, () => assert.fail()), /andamento/);
  release(); await first;
  assert.equal(await withLocalPauseLock(locks, async () => 'ok'), 'ok');
});

test('não executa sem suporte a bloqueios do navegador', async () => {
  await assert.rejects(withLocalPauseLock(null, () => assert.fail()), /indisponível/);
});
