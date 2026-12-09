import test from 'node:test';
import assert from 'node:assert/strict';
import {andamento,deliveryPendingSteps} from '../src/curadoria/top-performance/guru-media-andamento.mjs';

test('nome não definido permanece pendente e bloqueia entrega mesmo com comissão pendente',()=>{
 for(const infoOrigin of [false,true]){
  const offer={infoOrigin,affiliateUrl:'https://example.org/',productName:'Nome original',canonicalProductName:'   '};
  const step=andamento({offer})[0];assert.equal(step.estado,'Pendente');assert.match(step.motivo,/Definir nome do produto/);
  assert.ok(deliveryPendingSteps({offer}).some(s=>s.nome===step.nome));
 }
});
test('nome definido conclui acesso e mantém exceção de comissão de oferta Info',()=>{
 const offer={infoOrigin:true,affiliateUrl:'https://example.org/',canonicalProductName:'Produto'};
 assert.match(andamento({offer})[0].motivo,/Comissão/);
 assert.ok(!deliveryPendingSteps({offer}).some(s=>s.nome==='Acesso e dados do produto'));
 assert.equal(andamento({offer:{...offer,commissionOverrideUsd:50}})[0].estado,'Concluída');
});
