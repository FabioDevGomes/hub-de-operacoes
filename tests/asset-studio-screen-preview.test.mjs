import test from 'node:test';
import assert from 'node:assert/strict';
import { createScreenPreview } from '../src/asset-studio/screen-preview.mjs';

test('previews choose the correct processed image and discard stale results', async () => {
  const nodes = new Map();
  const node = name => {
    if (!nodes.has(name)) nodes.set(name, { style: {}, value: '', textContent: '', hidden: false, addEventListener(event, callback) { this[event] = callback; }, removeAttribute(name) { delete this[name]; } });
    return nodes.get(name);
  };
  const root = { querySelector: node };
  node('[data-screen-size]').value = 'monitor';
  const originalCreate = URL.createObjectURL, originalRevoke = URL.revokeObjectURL;
  const revoked = [];
  URL.createObjectURL = blob => `blob:${blob.id}`;
  URL.revokeObjectURL = url => revoked.push(url);
  let release;
  const deferred = new Promise(resolve => { release = resolve; });
  try {
    const preview = createScreenPreview(root, async (slot, file) => file.wait ? deferred : { blob: { id: file.id }, width: 100, height: 200 });
    const outdated = preview.set('desktop', { wait: true });
    await preview.set('desktop', { id: 'desktop' });
    release({ blob: { id: 'old' }, width: 1, height: 1 });
    await outdated;
    assert.equal(node('[data-processed="desktop"]').src, 'blob:desktop');
    await preview.set('mobile', { id: 'mobile' });
    assert.match(node('[data-screen-frame]').style.backgroundImage, /desktop/);
    node('[data-screen-size]').value = 'mobileSmall';
    node('[data-screen-size]').change();
    assert.match(node('[data-screen-frame]').style.backgroundImage, /mobile/);
    assert.equal(node('[data-screen-frame]').style.aspectRatio, '375 / 667');
    preview.clear('mobile');
    assert.equal(node('[data-screen-frame]').style.backgroundImage, '');
    assert.deepEqual(revoked, ['blob:mobile']);
  } finally { URL.createObjectURL = originalCreate; URL.revokeObjectURL = originalRevoke; }
});
