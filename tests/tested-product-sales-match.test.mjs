import { test } from 'node:test';
import assert from 'node:assert/strict';
import { indexTestedProductSales, matchTestedProductSales } from '../src/curadoria/top-performance/tested-product-sales-match.mjs';

test('associa nome completo normalizado e preserva vendas zero e fracionárias', () => {
  assert.deepEqual(matchTestedProductSales('Café Pro', [{ key: 'cafe pro', label: 'Café Pro', salesCount: 2.5 }]), { status: 'matched', sales: 2.5 });
  assert.deepEqual(matchTestedProductSales('Café Pro', [{ label: 'cafe pro', salesCount: 0 }]), { status: 'matched', sales: 0 });
});
test('índice reutilizável não conta chave e nome do mesmo produto duas vezes', () => {
  const index = indexTestedProductSales([{ key: 'cafe pro', label: 'Café Pro', salesCount: 4 }]);
  assert.deepEqual(matchTestedProductSales('Café Pro', index), { status: 'matched', sales: 4 });
});
test('associa nome inicial semelhante e prefere nome exato', () => {
  assert.deepEqual(matchTestedProductSales('CarbonOne Safe', [{ label: 'Carbonone', salesCount: 0 }]), { status: 'matched', sales: 0, approximate: true, productName: 'Carbonone' });
  assert.deepEqual(matchTestedProductSales('GloraMD Face Lift Serum', [{ label: 'GloraMD', salesCount: 3 }]), { status: 'matched', sales: 3, approximate: true, productName: 'GloraMD' });
  assert.deepEqual(matchTestedProductSales('Power Heat', [{ label: 'Power Heat Pro', salesCount: 3 }, { label: 'Power Heat', salesCount: 7 }]), { status: 'matched', sales: 7 });
  assert.equal(matchTestedProductSales('CarbonOne Safe', [{ label: 'Carbonone', salesCount: 0 }, { label: 'Carbonone Safe Plus', salesCount: 2 }]).status, 'ambiguous');
  assert.equal(matchTestedProductSales('Cat Pro', [{ label: 'Cat', salesCount: 1 }]).status, 'unmatched');
});
test('preserva estados ambíguos ou vendas indisponíveis', () => {
  assert.equal(matchTestedProductSales('Power Heat', [{ label: 'Power Heat', salesCount: 3 }, { key: 'power heat', salesCount: 7 }]).status, 'ambiguous');
  assert.equal(matchTestedProductSales('Power Heat', [{ label: 'Power Heat', salesCount: null }]).status, 'unavailable');
});
