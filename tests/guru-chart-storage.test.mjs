import {test,afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {createCurationBridge} from '../src/curadoria/curadoria-central-lab.mjs';
import {configureGuruCentral,saveOfferChart} from '../src/curadoria/top-performance/top-performance-storage.mjs';

afterEach(()=>configureGuruCentral(null));
test('gráficos são salvos por oferta e preservam dados e o outro gráfico',async()=>{
  let revision=1,record={offerId:'123',curationObservation:'Nota',affiliateUrl:'https://example.com/'};
  const request=async(path,input)=>{
    if(path==='/transaction/read')return {revision,results:input.operations.map(()=>({revision,record:{key:'123',value:structuredClone(record)}}))};
    assert.equal(input.expectedRevision,revision);record=structuredClone(input.operations[0].input.value);revision++;return {revision,results:[{}]};
  };
  const bridge=createCurationBridge({request,encode:async value=>structuredClone(value),decode:async value=>structuredClone(value)});configureGuruCentral(bridge);
  await saveOfferChart('123','trendsChartImage',new Blob(['trends'],{type:'image/png'}));
  await saveOfferChart('123','trendsChartImage2',new Blob(['trends 2'],{type:'image/png'}));
  await saveOfferChart('123','bipsChartImage',new Blob(['bips'],{type:'image/png'}));
  const saved=await bridge.getGuruRecord('offers','123');
  assert.ok(Number.isFinite(Date.parse(saved.trendsChartImageCapturedAt)));assert.ok(Number.isFinite(Date.parse(saved.bipsChartImageCapturedAt)));
  assert.equal(await saved.trendsChartImage.text(),'trends');assert.equal(await saved.bipsChartImage.text(),'bips');assert.equal(saved.curationObservation,'Nota');assert.equal(saved.affiliateUrl,'https://example.com/');
  assert.equal(await saved.trendsChartImage2.text(),'trends 2');assert.ok(Number.isFinite(Date.parse(saved.trendsChartImage2CapturedAt)));
  await assert.rejects(saveOfferChart('123','other',new Blob(['x'],{type:'image/png'})));
  await assert.rejects(saveOfferChart('123','trendsChartImage',new Blob(['x'],{type:'text/html'})));
});
