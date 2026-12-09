import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { publishPendingGoogleAdsAutoPauseServerSnapshots as publish } from '../src/google-ads/google-ads-auto-pause-server-service.mjs';
import { AUTO_PAUSE_CACHE_KEY as CACHE, AUTO_PAUSE_RECEIVED_KEY as RECEIVED } from '../src/google-ads/google-ads-auto-pause-cache-cleanup.mjs';
const id='11111111-1111-4111-8111-111111111111';
const snap={id,periodType:'D0',executionMode:'automatic',completedAtUtc:'2026-11-28T12:00:00Z',scope:'ALL',accountCount:1,accounts:[{scope:'ALL',queryComplete:true,configurationComplete:true,campaigns:[]}]};
const record=n=>({version:2,generatedAtUtc:`2026-11-${String(n).padStart(2,'0')}T12:00:00.000Z`,campaigns:[]});
function storage(entries={}) {const m=new Map(Object.entries(entries));return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v))};}
const token={'hub:tracking:api-token:v1':'a'.repeat(64)};
const already=async (_url, opt)=>({ok:true,json:async()=>({ok:true,snapshot_id:JSON.parse(opt.body).snapshot_id,already_received:true})});
const noDatabase={campanhas:[],diario:[]};
globalThis.CampaignDatabase={campaignTotalsMap:()=>new Map(),consecutiveZeroImpressionDays:()=>0};
test('após confirmação expira confirmados antigos e preserva pendentes',async()=>{
 const cache={old:record(1),pending:record(2),middle:record(3),[id]:record(28)};
 const s=storage({...token,[CACHE]:JSON.stringify(cache),[RECEIVED]:JSON.stringify(['old','middle'])});
 const r=await publish([snap],{storage:s,cryptoApi:webcrypto,fetchImpl:already,database:noDatabase,cacheRetentionNow:Date.parse('2026-12-05T00:00:00Z')});
 assert.equal(r.ok,true);assert.equal(r.sent,1);assert.deepEqual(Object.keys(JSON.parse(s.getItem(CACHE))),['pending']);
 assert.deepEqual(JSON.parse(s.getItem(RECEIVED)),['old','middle',id]);
});
test('falha no servidor preserva mais de 20 conjuntos pendentes, inclusive o novo',async()=>{
 const entries=Object.fromEntries(Array.from({length:21},(_,i)=>[`p${i}`,record(1)]));
 const s=storage({...token,[CACHE]:JSON.stringify(entries),[RECEIVED]:'[]'});
 const r=await publish([snap],{storage:s,cryptoApi:webcrypto,database:noDatabase,fetchImpl:async()=>({ok:false,status:503,json:async()=>({ok:false,error:'offline'})})});
 assert.equal(r.ok,false);assert.equal(Object.keys(JSON.parse(s.getItem(CACHE))).length,22);assert.deepEqual(JSON.parse(s.getItem(RECEIVED)),[]);
});
test('falha ao salvar confirmação mantém dados e relata envio sem confirmação local',async()=>{
 const original=JSON.stringify({old:record(1),middle:record(2),[id]:record(28)});
 const s=storage({...token,[CACHE]:original,[RECEIVED]:'["old","middle"]'});const set=s.setItem;
 s.setItem=(k,v)=>{if(k===RECEIVED)throw Error('quota');set(k,v)};
 const r=await publish([snap],{storage:s,cryptoApi:webcrypto,fetchImpl:already,database:noDatabase});
 assert.equal(r.ok,false);assert.equal(r.sent,0);assert.equal(r.pending,1);assert.equal(s.getItem(CACHE),original);
});
test('registro ilegível não é substituído e não há transmissão',async()=>{
 const s=storage({...token,[CACHE]:'{',[RECEIVED]:'[]'});let calls=0;
 const r=await publish([snap],{storage:s,cryptoApi:webcrypto,database:noDatabase,cacheRetentionNow:Date.parse('2026-12-05T00:00:00Z'),fetchImpl:async()=>{calls++;throw Error('não deveria transmitir')}});
 assert.equal(r.ok,false);assert.equal(calls,0);assert.equal(s.getItem(CACHE),'{');
});
test('confirmação conserva mais de 200 identificadores anteriores',async()=>{
 const old=Array.from({length:205},(_,i)=>`old${i}`),s=storage({...token,[CACHE]:JSON.stringify({[id]:record(28)}),[RECEIVED]:JSON.stringify(old)});
 const r=await publish([snap],{storage:s,cryptoApi:webcrypto,database:noDatabase,fetchImpl:already});
 assert.equal(r.ok,true);assert.deepEqual(JSON.parse(s.getItem(RECEIVED)),[...old,id]);
});
test('confirmação já salva evita novo envio e limpa apenas entradas confirmadas vencidas',async()=>{
 const raw=JSON.stringify({old:record(1),middle:record(2),[id]:record(28)});
 const s=storage({...token,[CACHE]:raw,[RECEIVED]:JSON.stringify(['old','middle',id])});let calls=0;
 const r=await publish([snap],{storage:s,cryptoApi:webcrypto,database:noDatabase,cacheRetentionNow:Date.parse('2026-12-05T00:00:00Z'),fetchImpl:async()=>{calls++;throw Error('não deveria transmitir')}});
 assert.equal(r.ok,true);assert.equal(r.sent,0);assert.equal(calls,0);assert.deepEqual(JSON.parse(s.getItem(CACHE)),{});
});
test('lista de confirmações inválida bloqueia envio e preserva dados',async()=>{
 const raw=JSON.stringify({old:record(1),[id]:record(28)}),s=storage({...token,[CACHE]:raw,[RECEIVED]:'{'});let calls=0;
 const r=await publish([snap],{storage:s,cryptoApi:webcrypto,database:noDatabase,fetchImpl:async()=>{calls++;throw Error('não deveria transmitir')}});
 assert.equal(r.ok,false);assert.equal(calls,0);assert.equal(s.getItem(CACHE),raw);assert.equal(s.getItem(RECEIVED),'{');
});
test('o mapa de IDs mantém todos os 205 registros anteriores',async()=>{
 const map=Object.fromEntries(Array.from({length:205},(_,i)=>[`old${i}`,id]));
 const source='new-non-uuid-snapshot', custom={...snap,id:source};
 const s=storage({...token,[CACHE]:JSON.stringify({[source]:record(28)}),[RECEIVED]:'[]','hub:google-ads:auto-pause-server-snapshot-ids:v1':JSON.stringify(map)});
 const r=await publish([custom],{storage:s,cryptoApi:webcrypto,database:noDatabase,fetchImpl:already});
 assert.equal(r.ok,true);const saved=JSON.parse(s.getItem('hub:google-ads:auto-pause-server-snapshot-ids:v1'));
 assert.equal(Object.keys(saved).length,206);assert.equal(saved.old0,id);assert.ok(saved[source]);
});
