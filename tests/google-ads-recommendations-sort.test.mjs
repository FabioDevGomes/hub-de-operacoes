import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sortRecommendations} from '../src/google-ads/google-ads-recommendations-view.mjs';

test('ordena datas cronologicamente e deixa ausências no fim nos dois sentidos',()=>{
  const rows=[{id:'ausente',firstSeen:''},{id:'novo',firstSeen:'2026-11-28T12:00:00Z'},{id:'antigo',firstSeen:'2026-11-24T12:00:00Z'}];
  assert.deepEqual(sortRecommendations(rows,'firstSeen','asc').map(r=>r.id),['antigo','novo','ausente']);
  assert.deepEqual(sortRecommendations(rows,'firstSeen','desc').map(r=>r.id),['novo','antigo','ausente']);
  assert.equal(rows[0].id,'ausente');
});
test('ordena categorias e situação pelo texto apresentado',()=>{
  const rows=[{id:1,type:'KEYWORD',active:true},{id:2,type:'CALLOUT_ASSET',active:false}];
  assert.deepEqual(sortRecommendations(rows,'category','asc').map(r=>r.id),[1,2]);
  assert.deepEqual(sortRecommendations(rows,'status','desc').map(r=>r.id),[2,1]);
});
