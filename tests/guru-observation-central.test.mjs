import {test,afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {createCurationBridge} from '../src/curadoria/curadoria-central-lab.mjs';
import {configureGuruCentral,saveOfferObservation,saveGuruCandidateReason,saveGuruProgressConfirmation,saveOfferVpnRequired} from '../src/curadoria/top-performance/top-performance-storage.mjs';

afterEach(()=>configureGuruCentral(null));
test('VPN é salva por oferta preservando dados e aceita somente booleanos',async()=>{
  let record={offerId:'123',productName:'Produto',affiliateUrl:'https://example.com/',curationProgressConfirmations:{page:'registro'}};
  const bridge={listGuruRecords:async()=>[],getGuruRecord:async()=>structuredClone(record),putGuruRecord:async()=>{},saveGuruCollection:async()=>{},updateGuruRecord:async(_store,_id,update)=>(record=update(structuredClone(record)))};
  configureGuruCentral(bridge);
  await saveOfferVpnRequired('123',true);let saved=await bridge.getGuruRecord('offers','123');assert.equal(saved.vpnRequired,true);assert.equal(saved.curationProgressConfirmations.page,'registro');assert.equal(saved.affiliateUrl,'https://example.com/');
  await saveOfferVpnRequired('123',false);saved=await bridge.getGuruRecord('offers','123');assert.equal(saved.vpnRequired,false);
  await assert.rejects(saveOfferVpnRequired('123','false'),/inválida/);
});
test('registro da pesquisa de imagens é persistido sem alterar os demais dados',async()=>{
  let record={offerId:'123',productName:'Produto',curationProgressConfirmations:{page:'anterior',keywords:'revisadas'},imageCountrySelection:['US']};
  const bridge={listGuruRecords:async()=>[],getGuruRecord:async()=>structuredClone(record),putGuruRecord:async()=>{},saveGuruCollection:async()=>{},updateGuruRecord:async(_store,_id,update)=>(record=update(structuredClone(record)))};
  configureGuruCentral(bridge);
  await saveGuruProgressConfirmation('123','imageSearch',JSON.stringify({location:'US',openedAt:'2026-11-29T12:00:00Z'}));
  const saved=await bridge.getGuruRecord('offers','123');
  assert.equal(JSON.parse(saved.curationProgressConfirmations.imageSearch).location,'US');
  assert.equal(saved.curationProgressConfirmations.page,'anterior');
  assert.equal(saved.curationProgressConfirmations.keywords,'revisadas');
  assert.deepEqual(saved.imageCountrySelection,['US']);
});
test('observações das duas abas são gravadas e lidas preservando os demais campos',async()=>{
  let revision=1,record={offerId:'123',productName:'Produto',affiliateUrl:'https://example.com/'};
  const request=async(path,input)=>{
    if(path==='/transaction/read')return {revision,results:input.operations.map(()=>({revision,record:{key:'123',value:structuredClone(record)}}))};
    assert.equal(path,'/transaction');assert.equal(input.expectedRevision,revision);
    record=structuredClone(input.operations[0].input.value);revision++;
    return {revision,results:[{}]};
  };
  const bridge=createCurationBridge({request,encode:async value=>structuredClone(value),decode:async value=>structuredClone(value)});
  configureGuruCentral(bridge);
  await saveOfferObservation('123','Nota Trends');
  await saveOfferObservation('123','Nota Glimpse','glimpseObservation');
  const saved=await bridge.getGuruRecord('offers','123');
  assert.equal(saved.curationObservation,'Nota Trends');
  assert.equal(saved.glimpseObservation,'Nota Glimpse');
  assert.equal(saved.affiliateUrl,'https://example.com/');
});

test('motivo é salvo no registro central preservando dados da oferta',async()=>{let revision=1,record={offerId:'123',affiliateUrl:'https://example.com/',curationObservation:'anterior'};const request=async(path,input)=>{if(path==='/transaction/read')return {revision,results:input.operations.map(()=>({revision,record:{key:'123',value:structuredClone(record)}}))};assert.equal(input.expectedRevision,revision);record=structuredClone(input.operations[0].input.value);return {revision:++revision,results:[{}]}};const bridge=createCurationBridge({request,encode:async value=>structuredClone(value),decode:async value=>structuredClone(value)});configureGuruCentral(bridge);await saveGuruCandidateReason('123','negative','oura','Concorrente');const saved=await bridge.getGuruRecord('offers','123');assert.equal(saved.keywordCandidateReasons.negative[0].reason,'Concorrente');assert.equal(saved.affiliateUrl,'https://example.com/');assert.equal(saved.curationObservation,'anterior')});
