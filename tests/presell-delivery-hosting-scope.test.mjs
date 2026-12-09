import test from 'node:test';
import assert from 'node:assert/strict';
import {scopeDeployJobsForDelivery,currentDeliveryDeployJobs} from '../src/copy-ficha/copy-ficha-deploy.mjs';
test('resumo considera apenas registros ativos da entrega selecionada',()=>{
 const jobs=[{id:'a',campaignDeliveryId:'a'},{id:'b',campaignDeliveryId:'b'},{id:'old',campaignDeliveryId:'a',status:'superseded'},{id:'legacy'}];
 assert.deepEqual(scopeDeployJobsForDelivery(jobs,{id:'a'}).map(x=>x.id),['a']);
 assert.deepEqual(scopeDeployJobsForDelivery(jobs,{id:'new'}),[]);
 assert.equal(scopeDeployJobsForDelivery(jobs,null).length,4);
 assert.equal(jobs.length,4);
});

test('hospedagem mostra somente lote da preparação atual sem alterar histórico',()=>{
 const jobs=[{id:'old',campaignDeliveryId:'a',targets:[{status:'pending'}]},{id:'new',campaignDeliveryId:'a',targets:[{status:'published'}]},{id:'other',campaignDeliveryId:'b',targets:[{status:'pending'}]}];
 const reviews=[{id:'r2',jobId:'new',campaignDeliveryId:'a',createdAtUtc:'2026-11-26T18:14:00Z'},{id:'r1',jobId:'old',campaignDeliveryId:'a',createdAtUtc:'2026-11-26T18:02:00Z'}];
 assert.deepEqual(currentDeliveryDeployJobs(jobs,{id:'a'},reviews).map(x=>x.id),['new']);
 assert.equal(jobs[0].targets[0].status,'pending');
 assert.deepEqual(currentDeliveryDeployJobs(jobs,{id:'a'},[...reviews,{id:'r3',campaignDeliveryId:'a',createdAtUtc:'2026-11-26T19:00:00Z'}]),[]);
 assert.equal(currentDeliveryDeployJobs(jobs,null,reviews).length,3);
});
