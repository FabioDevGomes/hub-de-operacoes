import test from 'node:test';
import assert from 'node:assert/strict';
import {policyAdKey,selectedPolicyAds,removePolicyAdsSequentially} from '../src/google-ads/policy-bulk-remove.mjs';
const row=(adId='3',topic='A')=>({item:{managerCustomerId:'1234567890',customerId:'1234567891',campaignId:'1',campaignName:'Campanha'},ad:{adGroupId:'2',adId},topic:{topic}});
test('seleção agrupa motivos do mesmo anúncio e ignora identidade incompleta',()=>{
  const first=row(),second=row('3','B'),other=row('4'),invalid=row('');
  const selected=new Set([policyAdKey(first),policyAdKey(other)]);
  assert.equal(policyAdKey(invalid),'');assert.equal(selectedPolicyAds([first,second,other,invalid],selected).length,2);
});
test('remove e registra anúncios em sequência',async()=>{
  const items=selectedPolicyAds([row('3'),row('4')],new Set([policyAdKey(row('3')),policyAdKey(row('4'))])),calls=[];
  const result=await removePolicyAdsSequentially({items,remove:async id=>calls.push('remove '+id.adId),markReviewed:async id=>calls.push('review '+id.adId)});
  assert.deepEqual(calls,['remove 3','review 3','remove 4','review 4']);assert.equal(result.results.length,2);assert.equal(result.notRun.length,0);
});
test('resultado incerto ou análise não registrada interrompe o restante',async()=>{
  for(const failing of ['remove','review']){
    const items=selectedPolicyAds([row('3'),row('4')],new Set([policyAdKey(row('3')),policyAdKey(row('4'))])),calls=[];
    const result=await removePolicyAdsSequentially({items,remove:async id=>{calls.push('remove '+id.adId);if(failing==='remove')throw Error('incerto')},markReviewed:async id=>{calls.push('review '+id.adId);if(failing==='review')throw Error('falha')}});
    assert.equal(result.results[0].status,failing==='remove'?'incerto':'registro_pendente');assert.equal(result.notRun.length,1);assert.ok(!calls.includes('remove 4'));
  }
});
