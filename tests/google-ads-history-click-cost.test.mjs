import { test } from 'node:test';
import assert from 'node:assert/strict';
import { historyClickCost } from '../src/google-ads/google-ads-history-click-cost.mjs';

test('soma variações de custo de campanhas com novos cliques sem misturar moedas', () => {
  const change = (currencyCode, before, after) => ({currencyCode, fields: [{key:'clicks',before:0,after:1},{key:'costMicros',before,after}]});
  assert.deepEqual(historyClickCost([change('USD',0,7150000),change('USD',1000000,3000000),change('BRL',0,4000000),{currencyCode:'USD',fields:[{key:'costMicros',before:0,after:9000000}]}]), {totals:[{currency:'USD',micros:9150000},{currency:'BRL',micros:4000000}],missing:0});
});

test('não inventa custos nem moeda quando faltam dados comparáveis', () => {
  assert.deepEqual(historyClickCost([{currencyCode:'USD',fields:[{key:'clicks',before:0,after:1}]},{fields:[{key:'clicks',before:0,after:1},{key:'costMicros',before:0,after:1000000}]}]), {totals:[],missing:2});
});
