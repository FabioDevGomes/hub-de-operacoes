import test from 'node:test';
import assert from 'node:assert/strict';
import { deliveryPickerStatus } from '../src/campaign-delivery/delivery-picker-status.mjs';

test('estado do seletor usa apenas etapas confirmadas e sinaliza incertezas', () => {
  assert.equal(deliveryPickerStatus(null), 'Andamento indisponível');
  assert.equal(deliveryPickerStatus({curadoria:true,assets:true,presell:false,campaign:false}), 'Curadoria concluída');
  assert.equal(deliveryPickerStatus({complete:true}), 'Entrega completa');
  assert.equal(deliveryPickerStatus({complete:true}, true), 'Necessita conferência');
  assert.equal(deliveryPickerStatus({ambiguous:true,curadoria:true}), 'Necessita conferência');
});
