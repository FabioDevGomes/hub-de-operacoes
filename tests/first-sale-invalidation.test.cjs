const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('src/index.template.html', 'utf8');
const between = (from, to) => { const start = source.indexOf(from), end = source.indexOf(to, start); assert.ok(start >= 0 && end > start); return source.slice(start, end); };
const publish = between('          overviewFirstSaleClicksByCampaign=new Map(firstSales.map', '\n          return true;');
const products = between('function testedProducts(){', '\n    let testedProductsController');
const cacheMatch = between('    function overviewTableCacheMatches(', '\n    function overviewTableSourcesCurrent(');

test('o índice novo preserva o contexto e reconstrói Produtos Testados com zero e ausência', () => {
  const context = { testedProducts: null, overviewStaticRows: [{ marker: 'preserved' }], tableRowsByMode: new Map() };
  let renders = 0;
  const sandbox = { derivedCache: context, derivedContext: () => context, state: { activeView: 'tested-products', productCatalog: {} }, firstSales: [{ campaignId: 'zero', clicks: 0 }, { campaignId: 'missing', clicks: null }], overviewFirstSaleClicksByCampaign: new Map([['old', 5]]), overviewFirstSaleClickIndexLoaded: false, renderTestedProducts: () => { renders++; }, currentCampaignRows: () => [], activeCampaignRows: () => [], manifestDates: () => ({ d0: '2026-11-30' }), overviewSnapshot: () => ({ rows: [] }), ProductCatalog: { normalize: x => x }, testedProductName() {}, campaignIdentity() {}, campaignSheet() {}, TestedProductsDomain: { buildProductsFromProjection: ({ firstSaleClicksByCampaign }) => [{ zero: firstSaleClicksByCampaign.get('zero'), missing: firstSaleClicksByCampaign.get('missing') }] } };
  vm.createContext(sandbox);
  vm.runInContext(products + '\nthis.getProducts=testedProducts;', sandbox);
  const old = sandbox.getProducts();
  vm.runInContext(publish, sandbox);
  assert.equal(sandbox.derivedCache, context);
  assert.equal(context.overviewStaticRows[0].marker, 'preserved');
  assert.equal(context.testedProducts, null);
  assert.equal(renders, 1);
  const fresh = sandbox.getProducts();
  assert.notEqual(fresh, old);
  assert.equal(fresh[0].zero, 0);
  assert.equal(fresh[0].missing, null);
});

test('cache da Visão geral é invalidado quando a referência do índice muda', () => {
  const sandbox = {}; vm.createContext(sandbox);
  vm.runInContext(cacheMatch + '\nthis.matches=overviewTableCacheMatches;', sandbox);
  const sources = { context: {}, billingRevenue: {}, billingSales: {}, firstSaleClicks: new Map() };
  assert.equal(sandbox.matches({ ...sources }, sources), true);
  assert.equal(sandbox.matches({ ...sources }, { ...sources, firstSaleClicks: new Map() }), false);
});
