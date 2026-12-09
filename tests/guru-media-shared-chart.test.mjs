import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sharedChartSource } from '../src/curadoria/top-performance/guru-media-shared-chart.mjs';

test('compartilha cada imagem apenas entre ofertas do mesmo produto e preserva a própria', () => {
  const image = new Blob(['imagem'], { type: 'image/png' });
  const destination = { offerId: '34739', productKey: 'vl plus active vital spray' };
  const source = { offerId: '34870', productKey: destination.productKey, trendsChartImage: image, trendsChartImage2: image, trendsChartImageCapturedAt: '2026-11-30T12:20:00Z' };
  const other = { offerId: '3', productKey: 'outro produto', trendsChartImage: image };
  assert.equal(sharedChartSource(destination, [other, source], 'trendsChartImage'), source);
  assert.equal(sharedChartSource(destination, [source], 'trendsChartImage2'), source);
  const own = { ...destination, trendsChartImage: image };
  assert.equal(sharedChartSource(own, [source], 'trendsChartImage'), own);
  assert.equal(sharedChartSource({ ...destination, productKey: '' }, [source], 'trendsChartImage'), null);
  assert.equal(sharedChartSource(destination, [other], 'trendsChartImage'), null);
});
