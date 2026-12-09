import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { calcularAvanco } from '../src/tracking/campaign-advance-domain.mjs';

test('conta sessões não marcadas, separa desconhecidas e exclui sessão inteira com teste', () => {
  const ev = (visitor_id, event_type, is_test, time = '2026-12-01T10:00:00Z') => ({ visitor_id, event_type, is_test, received_at_utc: time, presell_host: 'example.com', utm_campaign: '123' });
  const rows = [ev('a','page_view',0), ev('a','outbound_click',0,'2026-12-01T10:01:00Z'), ev('b','page_view',0), ev('b','outbound_click',1), ev('c','page_view',null), ev('c','outbound_click',0), ev('d','page_view',1), ev('e','page_view',0), { ...ev('f','page_view',0), utm_campaign: '456' }];
  assert.deepEqual(calcularAvanco(rows, '123'), { sessoes: 2, avancos: 1, testesExcluidos: 2, desconhecidas: 1, percentual: 50 });
});

test('relatório de produção aplica as mesmas categorias por sessão', async () => {
  const source = await readFile(new URL('../tracking-mvp/tools/tracking-clicks-report-service.php', import.meta.url), 'utf8');
  assert.match(source, /MAX\(CASE WHEN e\.is_test=1 THEN 1 ELSE 0 END\) AS has_test/);
  assert.match(source, /MAX\(CASE WHEN e\.is_test IS NULL THEN 1 ELSE 0 END\) AS has_unknown/);
  assert.match(source, /has_test=0 AND has_unknown=0 THEN advanced/);
  assert.match(source, /'excluded_tests'.*'unknown_sessions'/);
});
