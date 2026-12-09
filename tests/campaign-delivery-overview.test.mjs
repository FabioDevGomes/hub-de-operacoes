import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { deliveryOverview } from '../src/campaign-delivery/overview-domain.mjs';

test('resumo distingue ausência de zero e usa confirmações existentes', () => {
  const empty = deliveryOverview(null);
  assert.equal(empty[0].value, 'Indisponível');
  assert.equal(empty[1].value, '—');
  assert.equal(empty[2].value, '—');
  const result = deliveryOverview({complete:true,pages:0,batch:{campaigns:[{},{}]},shared:{images:true,sitelinks:false}});
  assert.deepEqual(result.map(item => item.value), ['Concluída','2','0','1/2 confirmados']);
});
test('resumo não atribui campanhas a lote ambíguo', () => {
  const result = deliveryOverview({ambiguous:true,batch:{campaigns:[{}]},pages:2,shared:{}});
  assert.equal(result[0].value, 'Conferência necessária');
  assert.equal(result[1].value, '—');
});
test('entregas duplicadas não aparecem como concluídas', () => {
  assert.equal(deliveryOverview({complete:true}, true)[0].value, 'Conferência necessária');
});
test('a tela preserva os acessos e os organiza em seções expansíveis', async () => {
  const html = await readFile(new URL('../src/campaign-delivery/index.html', import.meta.url), 'utf8');
  for (const label of ['Oferta e Curadoria','Pré-sells, hospedagem e tracking','Campanhas e contas','Copy e recursos do anúncio']) assert.match(html, new RegExp(`<summary>[^<]*${label}</summary>`));
  for (const stage of ['curadoria','presell','campaign']) assert.match(html, new RegExp(`data-stage-link="${stage}"`));
  assert.match(html, /id="deliveryOverview"/);
  assert.match(html, /id="deliveryData"/);
});
