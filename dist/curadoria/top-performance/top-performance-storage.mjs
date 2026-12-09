import { curationBridges } from '../central-bridge-slot.mjs';
import {setCandidateReason} from './guru-keyword-reasons.mjs?v=1';
import { planGuruFdpApply } from './guru-curadoria-fdp-apply.mjs?v=8';

export const DB_NAME = 'radar-top-performance';
export const DB_VERSION = 2;
export const STORES = Object.freeze({
  offers: 'offers',
  collections: 'collections',
  snapshots: 'collection_offer_snapshots',
  decisions: 'decisions',
  trends: 'trends',
  images: 'images',
});

export function configureGuruCentral(bridge) {
  if (bridge !== null && (!bridge || ['getGuruRecord', 'listGuruRecords', 'putGuruRecord', 'updateGuruRecord', 'saveGuruCollection'].some(name => typeof bridge[name] !== 'function'))) throw new Error('Ponte central incompleta');
  curationBridges.guru = bridge;
}

export function openTopPerformanceDB() {
  if (curationBridges.guru) return Promise.reject(new Error('Acesso IndexedDB direto não está integrado ao modo central.'));
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    let blocked = false;
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORES.offers)) db.createObjectStore(STORES.offers, { keyPath: 'offerId' });
      if (!db.objectStoreNames.contains(STORES.collections)) db.createObjectStore(STORES.collections, { keyPath: 'collectionId' });
      const snapshots = db.objectStoreNames.contains(STORES.snapshots)
        ? request.transaction.objectStore(STORES.snapshots)
        : db.createObjectStore(STORES.snapshots, { keyPath: 'snapshotId' });
      if (!snapshots.indexNames.contains('collectionId')) snapshots.createIndex('collectionId', 'collectionId');
      if (!snapshots.indexNames.contains('offerId')) snapshots.createIndex('offerId', 'offerId');
      if (!db.objectStoreNames.contains(STORES.decisions)) db.createObjectStore(STORES.decisions, { keyPath: 'offerId' });
      if (!db.objectStoreNames.contains(STORES.trends)) db.createObjectStore(STORES.trends, { keyPath: 'offerId' });
      if (!db.objectStoreNames.contains(STORES.images)) db.createObjectStore(STORES.images, { keyPath: 'offerId' });
    };
    request.onblocked = () => {
      blocked = true;
      reject(new Error('Feche ou atualize outras abas antigas do Hub para concluir a migração do banco Guru Media.'));
    };
    request.onsuccess = () => {
      const db = request.result;
      if (blocked) {
        db.close();
        return;
      }
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = () => reject(request.error);
  });
}

function withTransaction(storeNames, mode, configure) {
  return openTopPerformanceDB().then(db => new Promise((resolve, reject) => {
    let transaction;
    let result;
    let settled = false;
    const finish = (callback, value) => {
      if (settled) return;
      settled = true;
      db.close();
      callback(value);
    };
    try {
      transaction = db.transaction(storeNames, mode);
      transaction.oncomplete = () => finish(resolve, result);
      transaction.onerror = () => finish(reject, transaction.error || new Error('A transação do banco Guru Media falhou.'));
      transaction.onabort = () => finish(reject, transaction.error || new Error('A transação do banco Guru Media foi interrompida.'));
      configure(transaction, value => { result = value; });
    } catch (error) {
      try { transaction?.abort(); } catch {}
      finish(reject, error);
    }
  }));
}

export function getAll(store) {
  if (curationBridges.guru) return curationBridges.guru.listGuruRecords(store);
  return withTransaction(store, 'readonly', (transaction, setResult) => {
    const request = transaction.objectStore(store).getAll();
    request.onsuccess = () => setResult(request.result);
  });
}

export function getByKey(store, key) {
  if (curationBridges.guru) return curationBridges.guru.getGuruRecord(store, key);
  return withTransaction(store, 'readonly', (transaction, setResult) => {
    const request = transaction.objectStore(store).get(key);
    request.onsuccess = () => setResult(request.result || null);
  });
}

export function saveOfferObservation(offerId, observation, field = 'curationObservation') {
  const id = String(offerId || '').trim();
  const value = String(observation ?? '');
  if (!id || value.length > 10000 || !['curationObservation','glimpseObservation','producerReferenceUrl','offerLinkOverrideId'].includes(field)) return Promise.reject(new Error('Observação inválida.'));
  const update = previous => {
    if (!previous) throw new Error('Oferta não encontrada.');
    return {...previous, [field]:value};
  };
  if (curationBridges.guru) return curationBridges.guru.updateGuruRecord(STORES.offers, id, update);
  return withTransaction(STORES.offers, 'readwrite', (transaction, setResult) => {
    const store = transaction.objectStore(STORES.offers), request = store.get(id);
    request.onsuccess = () => {
      if (!request.result) { transaction.abort(); return; }
      const saved = update(request.result);
      store.put(saved); setResult(saved);
    };
  });
}

export function saveOfferVpnRequired(offerId, required) {
  const id=String(offerId||'').trim();
  if(!id||typeof required!=='boolean')return Promise.reject(new Error('Seleção de VPN inválida.'));
  const update=previous=>{if(!previous)throw new Error('Oferta não encontrada.');return {...previous,vpnRequired:required}};
  if(curationBridges.guru)return curationBridges.guru.updateGuruRecord(STORES.offers,id,update);
  return withTransaction(STORES.offers,'readwrite',(transaction,setResult)=>{
    const store=transaction.objectStore(STORES.offers),request=store.get(id);
    request.onsuccess=()=>{if(!request.result){transaction.abort();return}const saved=update(request.result);store.put(saved);setResult(saved)};
  });
}

export function saveGuruProgressConfirmation(offerId, field, value) {
  const id = String(offerId || '').trim();
  if (!id || !['page', 'keywords', 'imageSearch'].includes(field) || !(value === null || (typeof value === 'string' && value.length <= 200000))) return Promise.reject(new Error('Confirmação inválida.'));
  const update = previous => {
    if (!previous) throw new Error('Oferta não encontrada.');
    return {...previous, curationProgressConfirmations:{...(previous.curationProgressConfirmations || {}), [field]:value}};
  };
  if (curationBridges.guru) return curationBridges.guru.updateGuruRecord(STORES.offers, id, update);
  return withTransaction(STORES.offers, 'readwrite', (transaction, setResult) => {
    const store = transaction.objectStore(STORES.offers), request = store.get(id);
    request.onsuccess = () => { if (!request.result) { transaction.abort(); return; } const saved = update(request.result); store.put(saved); setResult(saved); };
  });
}
export function saveImageCountrySelection(offerId, selected, reason) {
  const id=String(offerId||'').trim(),codes=Array.isArray(selected)?selected.map(x=>String(x).trim().toUpperCase()):null,note=String(reason??'').trim();
  if(!id||!codes||codes.length>3||new Set(codes).size!==codes.length||codes.some(x=>!/^[A-Z]{2}$/.test(x))||note.length>2000) return Promise.reject(new Error('Seleção de países inválida.'));
  const update=previous=>{if(!previous)throw new Error('Oferta não encontrada.');const eligible=new Set([...(previous.countriesVisible||[]),...(previous.manualCountries||[])].map(x=>String(x).trim().toUpperCase()));if(codes.some(x=>!eligible.has(x)))throw new Error('País não elegível para esta oferta.');return {...previous,imageCountrySelection:codes,imageCountrySelectionReason:note}};
  if(curationBridges.guru)return curationBridges.guru.updateGuruRecord(STORES.offers,id,update);
  return withTransaction(STORES.offers,'readwrite',(transaction,setResult)=>{const store=transaction.objectStore(STORES.offers),request=store.get(id);request.onsuccess=()=>{try{const saved=update(request.result);store.put(saved);setResult(saved)}catch(error){transaction.abort()}}});
}
export function saveOfferChart(offerId, field, image) {
  const id = String(offerId || '').trim();
  if (!id || !['trendsChartImage', 'trendsChartImage2', 'bipsChartImage'].includes(field) || !(image instanceof Blob) || !['image/png', 'image/jpeg', 'image/webp'].includes(image.type) || !image.size || image.size > 3 * 1024 * 1024) return Promise.reject(new Error('Imagem inválida ou maior que 3 MB.'));
  const update = previous => {
    if (!previous) throw new Error('Oferta não encontrada.');
    return {...previous, [field]:image, [`${field}CapturedAt`]:new Date().toISOString()};
  };
  if (curationBridges.guru) return curationBridges.guru.updateGuruRecord(STORES.offers, id, update);
  return withTransaction(STORES.offers, 'readwrite', (transaction, setResult) => {
    const store = transaction.objectStore(STORES.offers), request = store.get(id);
    request.onsuccess = () => {
      if (!request.result) { transaction.abort(); return; }
      const saved = update(request.result);
      store.put(saved); setResult(saved);
    };
  });
}

export function put(store, value, { notifyCuration = true } = {}) {
  const write = curationBridges.guru ? curationBridges.guru.putGuruRecord(store, value) : withTransaction(store, 'readwrite', (transaction, setResult) => {
    transaction.objectStore(store).put(value);
    setResult(value);
  });
  return write.then(saved => {
    if (notifyCuration && ['decisions', 'trends', 'images'].includes(store) && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('curation-record-written', {
        detail: { origin: 'guru-media-ecommerce-gm', store, record: value },
      }));
    }
    return saved;
  });
}
export function trendSearchHistory(entry){const history=(Array.isArray(entry?.searchHistory)?entry.searchHistory:[]).filter(search=>search&&typeof search.searchedAt==='string'&&Number.isFinite(new Date(search.searchedAt).getTime())).map(search=>({term:String(search.term||'').trim(),searchedAt:search.searchedAt}));if(typeof entry?.lastSearchedAt==='string'&&Number.isFinite(new Date(entry.lastSearchedAt).getTime())&&!history.some(search=>search.searchedAt===entry.lastSearchedAt))history.push({term:'',searchedAt:entry.lastSearchedAt});return history.sort((a,b)=>new Date(b.searchedAt)-new Date(a.searchedAt))}
export function appendTrendSearch(entry,searchedAt,term){const normalizedTerm=String(term||'').trim();if(!normalizedTerm||!Number.isFinite(new Date(searchedAt).getTime()))return trendSearchHistory(entry);return[{term:normalizedTerm,searchedAt},...trendSearchHistory(entry)]}
export function setTrendSearchTimestamp(offerId, productName, searchedAt, searchedTerm) {
  if (curationBridges.guru) return curationBridges.guru.updateGuruRecord(STORES.trends, offerId, previous => {
    const current = previous || { offerId, productName, assessments: [] };
    return { ...current, offerId, productName, lastSearchedAt: searchedAt, searchHistory: appendTrendSearch(current, searchedAt, searchedTerm) };
  });
  return withTransaction(STORES.trends, 'readwrite', (transaction, setResult) => {
    const store = transaction.objectStore(STORES.trends);
    const request = store.get(offerId);
    request.onsuccess = () => {
      const current = request.result || { offerId, productName, assessments: [] };
      const saved = {
        ...current,
        offerId,
        productName,
        lastSearchedAt: searchedAt,
        searchHistory: appendTrendSearch(current, searchedAt, searchedTerm),
      };
      store.put(saved);
      setResult(saved);
    };
  });
}

export function saveCollection({ offers, collection, snapshots }) {
  if (curationBridges.guru) return curationBridges.guru.saveGuruCollection({ offers, collection, snapshots }).then(() => undefined);
  return withTransaction([STORES.offers, STORES.collections, STORES.snapshots], 'readwrite', transaction => {
    for (const item of offers) transaction.objectStore(STORES.offers).put(item);
    transaction.objectStore(STORES.collections).put(collection);
    for (const item of snapshots) transaction.objectStore(STORES.snapshots).put(item);
  });
}

// A aplicação é atômica no IndexedDB local; o modo central não oferece transação entre stores.
export function applyGuruFdpResponse(offerId,response) {
  const id=String(offerId||'').trim();
  if(!id) return Promise.reject(new Error('Oferta não identificada.'));
  if(curationBridges.guru) { if(typeof curationBridges.guru.applyGuruCurationResponse!=='function')return Promise.reject(new Error('Aplicação automática indisponível no modo central: serviço sem suporte; nenhuma alteração foi feita.')); return curationBridges.guru.applyGuruCurationResponse(id,response,planGuruFdpApply); }
  return withTransaction([STORES.offers,STORES.trends,STORES.images,STORES.decisions],'readwrite',(tx,setResult)=>{
    const names=[STORES.offers,STORES.trends,STORES.images,STORES.decisions],records={}; let remaining=names.length;
    for(const name of names){const req=tx.objectStore(name).get(id);req.onsuccess=()=>{records[name]=req.result||{};if(--remaining)return;try{const plan=planGuruFdpApply({offer:records.offers.offerId?records.offers:null,trend:records.trends,images:records.images,decision:records.decisions,response});if(!plan.alreadyApplied){for(const [store,key] of [[STORES.offers,'offer'],[STORES.trends,'trend'],[STORES.images,'images'],[STORES.decisions,'decision']])tx.objectStore(store).put(plan[key]);}setResult(plan)}catch(error){tx.abort();setResult(null)}}}
  });
}

export function saveGuruCandidateReason(offerId,type,term,reason){
 const id=String(offerId||'').trim();if(!id)return Promise.reject(new Error('Oferta inválida.'));
 const update=previous=>setCandidateReason(previous,type,term,reason);
 if(curationBridges.guru)return curationBridges.guru.updateGuruRecord(STORES.offers,id,update);
 return withTransaction(STORES.offers,'readwrite',(tx,setResult)=>{const store=tx.objectStore(STORES.offers),req=store.get(id);req.onsuccess=()=>{try{const saved=update(req.result);store.put(saved);setResult(saved)}catch(error){tx.abort()}}});
}
