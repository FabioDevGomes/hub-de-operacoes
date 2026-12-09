import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = path => readFile(new URL(path, import.meta.url), 'utf8');
const [html, app, controller, view, progress, store] = await Promise.all([
  read('../src/campaign-delivery/index.html'),
  read('../src/campaign-delivery/app.mjs'),
  read('../src/curadoria/clickbank-top-offers/clickbank-top-offers-page.mjs'),
  read('../src/curadoria/clickbank-top-offers/clickbank-top-offers-view.mjs'),
  read('../src/campaign-delivery/progress-domain.mjs'),
  read('../src/campaign-delivery/delivery-store.mjs'),
]);





