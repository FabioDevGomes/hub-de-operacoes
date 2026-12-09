import test from 'node:test';
import assert from 'node:assert/strict';
import {memoryIndexedDB} from './helpers/manual-memory-idb.mjs';
import * as Storage from '../src/curadoria/clickbank-top-offers/clickbank-top-offers-storage.mjs';
import {setCandidateReason} from '../src/curadoria/top-performance/guru-keyword-reasons.mjs';
import {listClickBankKeywordSources} from '../src/google-ads/google-ads-clickbank-keyword-bridge.mjs';
test('motivos preservam metadados e candidatas seguem para a integração ClickBank',async()=>{
 const previous=globalThis.indexedDB;globalThis.indexedDB=memoryIndexedDB();
 try{const id={offerKey:'synthetic',productKey:'product',offerName:'Product',seller:'seller'};
 await Storage.putOfferRecord(Storage.STORES.offerMetadata,{...id,manualCountries:['US'],canonicalProductName:'Product'});
 await Storage.putOfferRecord(Storage.STORES.trends,{...id,assessments:[],keywordCandidates:['"product"']});
 await Storage.putOfferRecord(Storage.STORES.images,{...id,searchTerm:'Product',assessments:[],negativeKeywordCandidates:['"competitor"']});
 const saved=await Storage.saveKeywordCandidateReason(id,'negative','"competitor"','Marca concorrente',setCandidateReason);
 assert.deepEqual(saved.manualCountries,['US']);assert.equal(saved.canonicalProductName,'Product');assert.equal(saved.keywordCandidateReasons.negative[0].reason,'Marca concorrente');
 const sources=await listClickBankKeywordSources();assert.deepEqual(sources[0].keywords,['"product"']);assert.deepEqual(sources[0].negativeKeywords,['"competitor"']);
 }finally{globalThis.indexedDB=previous}
});
