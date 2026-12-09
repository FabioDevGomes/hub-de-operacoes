import test from 'node:test';
import assert from 'node:assert/strict';
import { listPresellDeliveries, presellDeliveryUrl, presellDeliveryLabel, presellCurationUrl } from '../src/copy-ficha/presell-delivery-picker.mjs';
test('lista entregas centrais sem incluir removidas e preserva IDs', async () => {
  const client={list:async()=>({deliveries:[{id:'a',productName:'Produto',platformCode:'GM'},{id:'b',removedAtUtc:'2026-01-01'}]})};
  assert.deepEqual((await listPresellDeliveries({central:true,client})).map(x=>x.id),['a']);
  assert.equal(presellDeliveryUrl('a / b'),'/?view=copy&campaign_delivery_id=a%20%2F%20b');
  assert.match(presellDeliveryLabel({productName:'Produto',platformCode:'GM'}),/^Produto · GM · data não informada$/);
});
test('recusa navegação sem entrega e não transforma falha central em lista vazia', async () => {
  assert.throws(()=>presellDeliveryUrl(' '));
  await assert.rejects(listPresellDeliveries({central:true,client:{list:async()=>{throw Error('indisponível')}}}));
});

test('abre a curadoria da oferta identificada pela entrega',()=>{
  assert.equal(presellCurationUrl({id:'entrega 1',platformCode:'GM',offerKey:'34200'}),'/curadoria/top-performance/?offerId=34200&delivery_id=entrega%201');
  assert.equal(presellCurationUrl({id:'b',platformCode:'CB',offerKey:'produto/x'}),'/curadoria/clickbank-top-offers/?offerKey=produto%2Fx');
  assert.equal(presellCurationUrl({id:'a',platformCode:'GM'}),'');
  assert.equal(presellCurationUrl({id:'a',platformCode:'desconhecida',offerKey:'1'}),'');
});
