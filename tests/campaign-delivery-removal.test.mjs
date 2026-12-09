import test from 'node:test';
import assert from 'node:assert/strict';
import { createCampaignDelivery, getCampaignDeliveriesForOffer, listCampaignDeliveries, removeCurationDelivery, updateCampaignDeliveryCountriesForOffer } from '../src/campaign-delivery/delivery-store.mjs';
import { canRemoveCurationDelivery } from '../src/campaign-delivery/delivery-removal-domain.mjs';

function memory() {const values=new Map();return {getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)}}
test('remove da lista conservando o registro e permite uma nova entrega',()=>{
 const storage=memory();
 const original=createCampaignDelivery({offerKey:'1',offerName:'Oferta',productName:'Produto',countries:['US'],platformCode:'GM'},storage);
 const progress={curadoria:true,assets:false,presell:false,campaign:false,pages:0};
 removeCurationDelivery(original.id,progress,storage);
 assert.equal(getCampaignDeliveriesForOffer('1',storage,'GM').length,0);
 const replacement=createCampaignDelivery({offerKey:'1',offerName:'Oferta',productName:'Produto',countries:['US'],platformCode:'GM'},storage);
 updateCampaignDeliveryCountriesForOffer('1',['CA'],storage,'GM');
 const saved=listCampaignDeliveries(storage);
 assert.equal(saved.length,2);
 assert.deepEqual(saved.find(row=>row.id===original.id).countries,['US']);
 assert.deepEqual(saved.find(row=>row.id===replacement.id).countries,['CA']);
});
test('permite etapas iniciadas e bloqueia etapas posteriores concluídas ou estado ambíguo',()=>{
 const delivery={id:'1',openedAt:{}};
 const progress={curadoria:true};
 assert.equal(canRemoveCurationDelivery(delivery,progress),true);
 for(const addition of [{assets:true},{presell:true},{campaign:true},{ambiguous:true}]) assert.equal(canRemoveCurationDelivery(delivery,{...progress,...addition}),false);
 for(const addition of [{hasLinkedDraft:true},{hasLinkedJob:true},{hasCentralCopy:true},{batch:{}},{assets:true,assetsBypassed:true}]) assert.equal(canRemoveCurationDelivery(delivery,{...progress,...addition}),true);
 assert.equal(canRemoveCurationDelivery({...delivery,assetStudioWork:{status:'draft'}},progress),true);
 assert.equal(canRemoveCurationDelivery({...delivery,openedAt:{campaign:'2026-01-01'}},progress),true);
 assert.equal(canRemoveCurationDelivery(delivery,null),false);
});
