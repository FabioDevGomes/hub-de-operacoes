import test from 'node:test';
import assert from 'node:assert/strict';
import {selectCampaignDeliveryPresellType,CAMPAIGN_DELIVERY_STORAGE_KEY} from '../src/campaign-delivery/delivery-store.mjs';
test('selecionar tipo preserva dados da entrega e dos demais registros',()=>{
  const before=[{id:'delivery-a',productName:'A',unknown:{saved:true}},{id:'delivery-b',productName:'B'}];
  const values=new Map([[CAMPAIGN_DELIVERY_STORAGE_KEY,JSON.stringify(before)]]);
  const storage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};
  assert.equal(selectCampaignDeliveryPresellType('delivery-a','robusta',storage).presellType,'robusta');
  const after=JSON.parse(values.get(CAMPAIGN_DELIVERY_STORAGE_KEY));
  assert.deepEqual(after[0].unknown,before[0].unknown);
  assert.deepEqual(after[1],before[1]);
  assert.throws(()=>selectCampaignDeliveryPresellType('delivery-a','invalida',storage));
  assert.equal(JSON.parse(values.get(CAMPAIGN_DELIVERY_STORAGE_KEY))[0].presellType,'robusta');
});
