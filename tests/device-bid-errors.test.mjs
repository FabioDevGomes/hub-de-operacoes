import test from 'node:test';
import assert from 'node:assert/strict';
import {deviceBidRequest} from '../src/product-diary/device-bid-client.mjs';
const info={mappingStatus:'mapped',managerCustomerId:'1234567890',customerId:'2345678901',campaignId:'1',campaignName:'Campanha'};
test('informa mensagem específica e código seguro para conflitos',async()=>{
  for(const [code,expected] of [['campaign_status_changed','nome, status ou tipo'],['device_bid_criterion_missing','não retornou um critério'],['some_new_conflict','some_new_conflict']]){
    const fetchImpl=async()=>({ok:false,status:409,headers:{get:()=>null},json:async()=>({ok:false,error:code})});
    await assert.rejects(deviceBidRequest(info,'DESKTOP',null,{fetchImpl,token:'fake'}),new RegExp(expected));
  }
});
test('aceita leitura de campanha com conflito de grupo, mas rejeita resultado incompleto',async()=>{
  const response={ok:true,operation:'read_device_bid',verified:true,customer_id:'2345678901',campaign_id:'1',device:'DESKTOP',multiplier:1.05,target_cpa_micros:'60000000',can_adjust:false,group_multipliers:[1.1],verified_at_utc:'2026-12-04T15:30:00Z'};
  const fetchImpl=async()=>({ok:true,status:200,headers:{get:()=>null},json:async()=>response});
  const result=await deviceBidRequest(info,'DESKTOP',null,{fetchImpl,token:'fake'});
  assert.equal(result.can_adjust,false);assert.deepEqual(result.group_multipliers,[1.1]);
  delete response.can_adjust;
  await assert.rejects(deviceBidRequest(info,'DESKTOP',null,{fetchImpl,token:'fake'}),/precisa ser atualizado/);
});
