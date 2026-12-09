import test from 'node:test';
import assert from 'node:assert/strict';
import { groupSearchClicks, searchCostPerConversion } from '../src/product-diary/search-clicks.mjs';

test('custo por conversão usa o total e preserva conversões ausentes ou zero', () => {
  assert.equal(searchCostPerConversion(24950000, 1, true), 24.95);
  assert.equal(searchCostPerConversion(30000000, 1.5, true), 20);
  assert.equal(searchCostPerConversion(30000000, 0, true), null);
  assert.equal(searchCostPerConversion(30000000, 1, false), null);
  assert.equal(searchCostPerConversion(null, 1, true), null);
});

const row = (overrides = {}) => ({ campaignId: '1', searchTerm: 'termo', keywordText: 'palavra', clicks: 1, costMicros: 100, conversions: 0, ...overrides });
test('exibe conversões fracionárias somadas por termo e palavra-chave', () => {
  const result = groupSearchClicks([row({ conversions: .25 }), row({ conversions: .5 }), row({ searchTerm: 'outro' }), row({ campaignId: '2', conversions: 9 })], '1');
  assert.equal(result.showConversions, true);
  assert.equal(result.conversions, .75);
  assert.equal(result.items.find(item => item.term === 'termo').conversions, .75);
  assert.equal(result.items.find(item => item.term === 'outro').conversions, 0);
});
test('oculta a coluna sem conversões e preserva dados desconhecidos', () => {
  assert.equal(groupSearchClicks([row(), row({ conversions: null })], '1').showConversions, false);
  const partial = groupSearchClicks([row({ conversions: 1 }), row({ conversions: null })], '1');
  assert.equal(partial.showConversions, true);
  assert.equal(partial.conversionsComplete, false);
  assert.equal(partial.items[0].conversionsComplete, false);
});
