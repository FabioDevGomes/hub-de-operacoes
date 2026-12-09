import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

test('campanhas TrackVita numeradas compartilham produto sem alterar outros nomes', async () => {
  const html = await readFile(new URL('../src/index.template.html', import.meta.url), 'utf8');
  const start = html.indexOf('function testedProductName(c)');
  const end = html.indexOf('\n', start);
  assert.ok(start >= 0 && end > start);
  const productName = vm.runInNewContext('(' + html.slice(start, end).trim() + ')');
  for (const iteration of ['01', '02', '12', '03B']) {
    assert.equal(productName({nome_mcc:`26/11 - TrackVita ${iteration} (GM-BB-US) 30% - U$ 65.00`}), 'TrackVita');
  }
  assert.equal(productName({nome_mcc:'26/11 - TrackVita 01 (GM-NBB-US) 40% - U$ 65.00'}), 'TrackVita');
  assert.equal(productName({nome_mcc:'26/11 - VenoPlus 8 25 (CB-NBB-US) 40% - U$ 88.00'}), 'VenoPlus 8 25');
  assert.equal(productName({nome_mcc:'26/11 - TrackVita 2'}), 'TrackVita 2');
  assert.equal(productName({nome_mcc:'26/11 - TrackVita 01 (GM-BB-US)'}), 'TrackVita 01');
});
