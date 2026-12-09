import test from 'node:test';
import assert from 'node:assert/strict';
import { createHistoryRenderScheduler } from '../src/google-ads/history-render-scheduler.mjs';

test('agrupa resultados concorrentes e renderiza resultados posteriores', () => {
  const queue = [], snapshots = new Map(), rendered = [];
  const request = createHistoryRenderScheduler({
    render: () => rendered.push([...snapshots.entries()]),
    schedule: (callback, delay) => { assert.equal(delay, 40); queue.push(callback); },
  });
  for (let id = 0; id < 20; id++) { snapshots.set(id, id === 5 ? { error: true } : { loaded: true }); request(); }
  assert.equal(queue.length, 1);
  queue.shift()();
  assert.equal(rendered[0].length, 20);
  assert.deepEqual(rendered[0][5][1], { error: true });
  snapshots.set(20, { loaded: true });
  request();
  assert.equal(queue.length, 1);
  queue.shift()();
  assert.equal(rendered[1].length, 21);
});

test('não renderiza uma raiz desconectada e permite agendar novamente', () => {
  const queue = []; let connected = false, renders = 0;
  const request = createHistoryRenderScheduler({ render: () => renders++, isConnected: () => connected, schedule: fn => queue.push(fn) });
  request(); queue.shift()();
  assert.equal(renders, 0);
  connected = true; request(); queue.shift()();
  assert.equal(renders, 1);
});
