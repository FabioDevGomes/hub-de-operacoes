import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizePresellType, presellTypeLabel, presellVersionScope } from '../src/copy-ficha/presell-type.mjs';

test('entregas antigas continuam usando pop-up e a mesma chave', () => {
  assert.equal(normalizePresellType(undefined), 'popup');
  assert.equal(presellVersionScope('delivery-123', undefined), 'delivery-123');
});

test('robusta tem escopo separado e não altera o identificador de entrega', () => {
  assert.equal(presellVersionScope('delivery-123', 'robusta'), 'delivery-123::presell::robusta');
  assert.equal(presellTypeLabel('robusta'), 'Pré-sell robusta');
});

test('rejeita tipo desconhecido e entrega ausente', () => {
  assert.throws(() => normalizePresellType('outro'));
  assert.throws(() => presellVersionScope('', 'robusta'));
});
