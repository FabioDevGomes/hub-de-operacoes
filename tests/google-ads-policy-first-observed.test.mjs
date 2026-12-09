import test from 'node:test';
import assert from 'node:assert/strict';
import {policyFirstObservations,policyReviewIdentity} from '../src/google-ads/google-ads-policy-review-domain.mjs';
import {createPolicyCentral} from '../src/google-ads/google-ads-policy-central.mjs';

const item=(date,episode='a',customerId='1234567891')=>({managerCustomerId:'1234567890',customerId,campaignId:'123',readAtUtc:date,ads:[{adGroupId:'456',adId:'789',topics:[{topic:'DESTINATION_NOT_WORKING',episode}]}]});
const key=i=>policyReviewIdentity(i,i.ads[0],i.ads[0].topics[0]);
test('primeira observação usa menor data por conta, anúncio, motivo e episódio',()=>{
 const latest=item('2026-11-24T18:00:00Z'),old=item('2026-11-22T18:00:00Z'),other=item('2026-11-23T18:00:00Z','b');
 const result=policyFirstObservations([[latest],[other,old],[item('inválida')]]);
 assert.equal(result[key(latest)],old.readAtUtc);assert.equal(result[key(other)],other.readAtUtc);
 assert.equal(Object.keys(result).length,2);
});
test('lê histórico paginado sem gravar e retorna primeira observação salva',async()=>{
 const entries=[item('2026-11-24T18:00:00Z'),item('2026-11-22T18:00:00Z')],calls=[];
 const fetchImpl=async(url,options)=>{const body=JSON.parse(options.body);calls.push({url,body});const offset=body.operations[0].input.offset;
  return {ok:true,json:async()=>({revision:3,results:[{revision:3,records:[{value:JSON.stringify({schemaVersion:1,accounts:[{results:[entries[offset]]}]})}],nextOffset:offset===0?1:null}]})}};
 const first=await createPolicyCentral({fetchImpl}).getFirstObservations();
 assert.equal(first[key(entries[0])],entries[1].readAtUtc);assert.equal(calls.length,2);assert.ok(calls.every(x=>x.url==='/central/transaction/read'));
});
test('histórico incompleto não é apresentado como primeira data',async()=>{
 const fetchImpl=async()=>({ok:true,json:async()=>({revision:3,results:[{revision:3,records:[],nextOffset:0}]})});
 await assert.rejects(createPolicyCentral({fetchImpl}).getFirstObservations(),/incompleto/);
});
