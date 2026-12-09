import {test} from 'node:test';
import assert from 'node:assert/strict';
import {selectSafeGuruMatches,queueGuruReconciliation} from '../src/billing/gurumedia-capture-reconciliation.mjs';
import {upsertMccConversionSalesToTransaction} from '../src/billing/billing-storage.mjs';

const key='7d65a86a-9678-4ac2-a01b-26a0fa002343';
function fixture(){return {base:{campanhas:[{id:'a',nome_mcc:'Campanha A',conta_id:'1234567890'}],google_ads_api_daily_captures:[{customerId:'1234567890',timeZone:'America/Sao_Paulo',capturedAtUtc:'2026-12-05T10:00:00Z'}]},sales:[{sale_id:'s',source:'gurumedia_postback',source_ref:'gurumedia_postback:'+key,account:'1234567890',source_conversion_at_utc:'2026-12-03T15:00:00Z',value_usd:70,active:true},{sale_id:'m',source:'mcc_conversion_aggregate',campaign_id:'a',account:'1234567890',sale_date:'2026-12-03',value_usd:70,conversion_count:1,active:true}],audit:[],attributions:new Map([[key,{status:'matched',campaignId:'42'}]]),inventory:new Map([['a',{mappingStatus:'mapped',campaignId:'42'}]])}}
test('conciliável somente com identidade, data, conta e valor seguros',()=>{const x=fixture();assert.equal(selectSafeGuruMatches(x).length,1);x.sales[1].value_usd=60;assert.equal(selectSafeGuruMatches(x).length,0);x.sales[1].value_usd=70;x.attributions.get(key).campaignId='43';assert.equal(selectSafeGuruMatches(x).length,0)});
test('preserva desvinculação manual, ambiguidades e ausência de dados',()=>{const x=fixture();x.audit.push({entity_id:'s',action:'gurumedia_sale_unlinked_from_mcc'});assert.equal(selectSafeGuruMatches(x).length,0);x.audit=[];x.sales.push({...x.sales[1],sale_id:'m2'});assert.equal(selectSafeGuruMatches(x).length,0);x.sales.pop();x.attributions=null;assert.equal(selectSafeGuruMatches(x).length,0)});
test('captura e conciliação ficam na mesma transação antes da publicação',()=>{
  const x=fixture(),queue=[],sales=new Map([['s',x.sales[0]]]),audit=[],ops=[];
  const request=(operation)=>{const q={};queue.push(()=>{q.result=operation();q.onsuccess?.()});return q};
  const stores={billing_sales:{get:id=>request(()=>sales.get(id)),getAll:()=>request(()=>[...sales.values()]),put:s=>{queue.push(()=>{sales.set(s.sale_id,s);ops.push('put')})},add:s=>{queue.push(()=>{sales.set(s.sale_id,s);ops.push('add')})}},billing_audit:{getAll:()=>request(()=>audit),add:a=>{queue.push(()=>audit.push(a))}}};
  const tx={objectStore:name=>stores[name],abort:()=>{throw Error('abort')}};
  upsertMccConversionSalesToTransaction(tx,[{...x.sales[1],data_source:'google_ads_api',confirmation_status:'confirmed',source_period:'d1'}],{sourceMode:'api',onQueued:()=>queueGuruReconciliation(tx,{...x,base:x.base,onError:error=>{throw error}})});
  assert.equal(sales.has('m'),false);
  while(queue.length)queue.shift()();
  assert.equal(sales.get('m').conversion_count,0);assert.equal(sales.get('m').active,false);assert.equal(sales.get('s').mcc_match_aggregate_id,'m');assert.ok(audit.some(a=>a.action==='mcc_aggregate_adjusted_for_gurumedia_sale'));
});
