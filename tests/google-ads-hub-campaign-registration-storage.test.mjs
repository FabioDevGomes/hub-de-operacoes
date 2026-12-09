import {test} from 'node:test';
import assert from 'node:assert/strict';
import {registerHubCampaignsAtomically} from '../src/google-ads/google-ads-hub-campaign-registration-storage.mjs';

function fakeDb(initial){
  let saved=structuredClone(initial),closed=false;
  return {get saved(){return saved},get closed(){return closed},transaction(){
    const tx={error:null,abort(){queueMicrotask(()=>tx.onabort())}};
    const store={get(){const req={};queueMicrotask(()=>{req.result=structuredClone(saved);req.onsuccess();if(!tx.aborted)queueMicrotask(()=>tx.oncomplete?.())});return req},put(value){saved=structuredClone(value)}};
    tx.objectStore=()=>store;return tx;
  },close(){closed=true}};
}
test('registro usa a base mais recente dentro da transação e preserva dados recebidos de outra aba',async()=>{
  const db=fakeDb({schema:'hub',other:'atualizado',campaigns:['antiga']});
  const database={SCHEMA:'hub',registerGoogleAdsHubCreatedCampaigns(base,campaigns){return{changed:true,base:{...base,campaigns:[...base.campaigns,...campaigns]}}}};
  const result=await registerHubCampaignsAtomically(['nova'],{database,openDb:async()=>db,source:'saved_hub_batch'});
  assert.deepEqual(result.base.campaigns,['antiga','nova']);assert.equal(db.saved.other,'atualizado');assert.equal(db.closed,true);
});
test('base inválida cancela a transação sem gravar',async()=>{
  const db=fakeDb({schema:'other',value:'preservado'});const database={SCHEMA:'hub'};
  await assert.rejects(registerHubCampaignsAtomically([],{database,openDb:async()=>db}),/não está disponível/);
  assert.equal(db.saved.value,'preservado');assert.equal(db.closed,true);
});
