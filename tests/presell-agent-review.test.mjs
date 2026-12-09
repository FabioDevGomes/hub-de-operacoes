import test from 'node:test';
import assert from 'node:assert/strict';
import { listAgentReviews, saveAgentReview, markAgentReviewQueued, addAgentReviewSummary } from '../src/copy-ficha/presell-agent-review.mjs';
function memory(value='[]') { let saved=value; return { getItem:()=>saved, setItem:(_key,next)=>{ saved=next; }, value:()=>saved }; }
test('preserva revisões anteriores e registra o envio sem removê-las', () => {
  const storage=memory('[{"id":"old","targets":[],"status":"queued"}]');
  const item=saveAgentReview({product:'P',campaignDeliveryId:'entrega',targets:[{ready:true}]},{storage,makeId:()=> 'new'});
  markAgentReviewQueued(item.id,'job',{storage});
  const entries=listAgentReviews(storage);
  assert.equal(entries.length,2); assert.equal(entries[0].id,'old'); assert.equal(entries[1].jobId,'job');
});
test('recusa histórico corrompido sem gravar', () => {
  const storage=memory('{');
  assert.throws(()=>saveAgentReview({product:'P',campaignDeliveryId:'e',targets:[{ready:true}]},{storage,makeId:()=> 'id'}));
  assert.equal(storage.value(),'{');
});
test('preserva e associa resumo à resposta sem alterar revisões antigas', () => {
  const storage=memory('[{"id":"old","targets":[],"status":"pending"}]');
  saveAgentReview({product:'P',campaignDeliveryId:'e',targets:[{ready:true}],resumo:'Ajuste no celular',fdpNumero:6},{storage,makeId:()=> 'new'});
  addAgentReviewSummary('old','Versão anterior',2,{storage});
  addAgentReviewSummary('new','Não substituir',7,{storage});
  const records=listAgentReviews(storage);
  assert.equal(records[0].resumo,'Versão anterior');
  assert.equal(records[1].resumo,'Ajuste no celular');
  assert.equal(records[1].fdpNumero,6);
});

test('guarda a verificação da Response no histórico sem alterar registros antigos',()=>{
 const storage=memory('[{"id":"old","targets":[],"status":"queued"}]');
 const verificacao={imagem:{situacao:'concluido',observacao:'Produto preservado'}};
 saveAgentReview({product:'P',campaignDeliveryId:'e',targets:[{ready:true}],verificacao},{storage,makeId:()=> 'new'});
 const records=listAgentReviews(storage);assert.equal(records[0].verificacao,undefined);assert.deepEqual(records[1].verificacao,verificacao);
});
