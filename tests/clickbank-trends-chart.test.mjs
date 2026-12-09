import test from 'node:test';
import assert from 'node:assert/strict';
import {memoryIndexedDB} from './helpers/manual-memory-idb.mjs';
import * as Storage from '../src/curadoria/clickbank-top-offers/clickbank-top-offers-storage.mjs';
import {curationBridges} from '../src/curadoria/central-bridge-slot.mjs';

test('gráficos preservam dados da oferta e sobrevivem ao backup JSON',async()=>{
 const original=globalThis.indexedDB;globalThis.indexedDB=memoryIndexedDB();
 try{const id={offerKey:'offer',productKey:'product',offerName:'Product',seller:'seller'};
 await Storage.putOfferRecord(Storage.STORES.offerMetadata,{...id,manualCountries:['US'],canonicalProductName:'Nome'});
 const a=new Blob(['image1'],{type:'image/png'}),b=new Blob(['image2'],{type:'image/webp'});
 await Storage.saveClickBankTrendChart(id,'trendsChartImage',a);
 const saved=await Storage.saveClickBankTrendChart(id,'trendsChartImage2',b);
 assert.deepEqual(saved.manualCountries,['US']);assert.equal(saved.canonicalProductName,'Nome');assert.equal(await saved.trendsChartImage.text(),'image1');assert.equal(await saved.trendsChartImage2.text(),'image2');
 const backup=JSON.parse(JSON.stringify(await Storage.exportBackup()));assert.match(backup.offerMetadata[0].trendsChartImage,/^data:image\/png;base64,/);
 globalThis.indexedDB=memoryIndexedDB();await Storage.mergeBackup(backup);const [restored]=await Storage.getAll(Storage.STORES.offerMetadata);
 assert.equal(await restored.trendsChartImage.text(),'image1');assert.equal(await restored.trendsChartImage2.text(),'image2');
 await assert.rejects(Storage.saveClickBankTrendChart(id,'trendsChartImage',new Blob(['x'],{type:'text/plain'})),/inválida/);
 }finally{globalThis.indexedDB=original}
});
test('base central recebe atualização parcial que preserva metadados',async()=>{
 const old=curationBridges.clickbank;let value={offerKey:'offer',manualCountries:['CA'],productKey:'product',offerName:'Product',seller:'seller',canonicalProductName:'Nome'};
 curationBridges.clickbank={updateClickBankRecords:async entries=>{value=entries[0].transform(value);return [value]}};
 try{const saved=await Storage.saveClickBankTrendChart({offerKey:'offer',productKey:'product',offerName:'Product',seller:'seller'},'trendsChartImage',new Blob(['img'],{type:'image/png'}));assert.deepEqual(saved.manualCountries,['CA']);assert.equal(saved.canonicalProductName,'Nome');assert.equal(await saved.trendsChartImage.text(),'img');}finally{curationBridges.clickbank=old}
});
