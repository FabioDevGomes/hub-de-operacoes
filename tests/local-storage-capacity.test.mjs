import test from 'node:test';
import assert from 'node:assert/strict';
import {localStorageCapacity} from '../src/google-ads/local-storage-capacity.mjs';

test('measures keys and values without writing and reports both thresholds', () => {
  const data = new Map([['a', '1234567']]);
  const storage = {get length(){return data.size;}, key(i){return [...data.keys()][i];}, getItem(k){return data.get(k) ?? null;}};
  assert.deepEqual(localStorageCapacity(storage, 10), {used: 8, limit: 10, level: 'warning'});
  data.set('b', '1');
  assert.equal(localStorageCapacity(storage, 10).level, 'critical');
  assert.equal(localStorageCapacity(storage, 100).level, 'normal');
  assert.equal(localStorageCapacity({get length(){throw Error('unavailable');}}), null);
});
