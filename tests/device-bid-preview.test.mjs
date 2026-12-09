import test from 'node:test';
import assert from 'node:assert/strict';
import {deviceBidPreview} from '../src/product-diary/device-bid-preview.mjs';
test('prévia altera CPA por dispositivo e preserva exclusão distinta',()=>{
  const preview=deviceBidPreview(1,60000000,-50);
  assert.equal(preview.currentTargetMicros,60000000);
  assert.equal(preview.newTargetMicros,30000000);
  assert.equal(preview.multiplier,.5);
  assert.equal(deviceBidPreview(.5,60000000,-100).multiplier,0);
  assert.throws(()=>deviceBidPreview(1,60000000,-95));
  assert.throws(()=>deviceBidPreview(1,null,50));
});
