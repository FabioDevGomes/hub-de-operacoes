import test from 'node:test';
import assert from 'node:assert/strict';
import { queryTracks } from '../src/hub-mcp/tracks-query.mjs';
const base = { mccs:[{id:'m',nome:'MCC'}], campanhas:[{nome_mcc:'01/12 - Produto Exemplo 01 (GM-US) 30% - US$ 10',conta_id:'1234566497',mcc_id:'m',status:'ativa'}] };
const track = hostname => ({hostname,productLabel:'Produto Exemplo - conta 6497',productKey:'produto-exemplo-conta-6497',platform:'gurumedia',offerId:null});
const cache = rows => ({loaded:true,updatedAtUtc:'2026-12-06T12:00:00.000Z',rows});
test('retorna candidatos com a data, sem afirmar vínculo confirmado', () => {
  const result = queryTracks(cache([track('a.example.com')]),base);
  assert.equal(result.updated_at_utc,'2026-12-06T12:00:00.000Z');
  assert.equal(result.tracks[0].status,'candidatos_por_nome_e_conta');
  assert.equal(result.tracks[0].campaigns.length,1);
});
test('distingue domínios repetidos, contas ambíguas e cache ausente', () => {
  assert.equal(queryTracks(cache([track('a.example.com'),track('b.example.com')]),base).tracks[0].status,'tracks_ambiguas');
  const conflicting = {...base,campanhas:[...base.campanhas,{...base.campanhas[0],conta_id:'5555556497'}]};
  assert.equal(queryTracks(cache([track('a.example.com')]),conflicting).tracks[0].status,'conta_ambigua');
  assert.equal(queryTracks({loaded:false},base).total,null);
});
