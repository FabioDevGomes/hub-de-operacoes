import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/product-diary/observation-domain.js';
test('registra ajuste confirmado uma vez sem alterar os dados anteriores',()=>{
  const base={campanhas:[{id:'a'}],observacoes_diario:[]},input={campaignId:'a',device:'MOBILE',verifiedAtUtc:'2026-12-04T15:30:00Z',previousMultiplier:1,multiplier:.5};
  const updated=globalThis.ProductDiaryObservations.appendDeviceBidEvent(base,input,'2026-12-04T15:31:00Z');
  assert.equal(base.observacoes_diario.length,0);assert.equal(updated.observacoes_diario[0].data,'2026-12-04');assert.equal(updated.observacoes_diario[0].eventos[0].multiplicador_novo,.5);
  assert.equal(globalThis.ProductDiaryObservations.appendDeviceBidEvent(updated,input),updated);
  assert.throws(()=>globalThis.ProductDiaryObservations.appendDeviceBidEvent(base,{...input,device:'UNKNOWN'}));
});
test('mostra o último ajuste confirmado de cada dispositivo e ignora registros inválidos',()=>{
  const event=(device,multiplier,date)=>({tipo:'google_ads_device_bid',dispositivo:device,multiplicador_novo:multiplier,ocorrido_em_utc:date});
  const observations=[{eventos:[event('MOBILE',.5,'2026-12-01T12:00:00Z'),event('DESKTOP',1,'2026-12-02T12:00:00Z')]},{eventos:[event('MOBILE',.6,'2026-12-03T12:00:00Z'),event('MOBILE',null,'2026-12-04T12:00:00Z'),event('TABLET',.2,'inválido')]}];
  const result=globalThis.ProductDiaryObservations.latestDeviceBidAdjustments(observations);
  assert.equal(result.MOBILE.multiplier,.6);assert.equal(result.DESKTOP.multiplier,1);assert.equal(result.TABLET,undefined);
});
