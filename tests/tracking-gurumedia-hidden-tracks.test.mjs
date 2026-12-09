import test from 'node:test';
import assert from 'node:assert/strict';
import { canHideTrack, readHiddenTracks, setTrackHidden, trackIdentity, HIDDEN_TRACKS_KEY } from '../src/tracking/tracking-gurumedia-hidden-tracks.mjs';

test('oculta somente Track identificada sem campanha ativa ou status desconhecido', () => {
  const track = {productKey:'produto-conta-9737',productLabel:'Produto - conta 9737',presellHost:'exemplo.shop'};
  const row = {product:'Produto',account:'761-756-9737',status:'pausada'};
  assert.equal(canHideTrack(track, [row]), true);
  assert.equal(canHideTrack(track, [row, {...row,status:'ativa'}]), false);
  assert.equal(canHideTrack(track, [row, {...row,status:null}]), false);
  assert.equal(canHideTrack(track, []), false);
  assert.equal(canHideTrack({...track,presellHost:''}, [row]), false);
  assert.equal(canHideTrack(track, [row, {...row,account:'111-222-9737'}]), false);
});

test('preferência é reversível por produto e domínio e preserva outras Tracks', () => {
  const values = new Map();
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key,value) => values.set(key,value) };
  const first = {productKey:'produto-conta-9737',presellHost:'EXEMPLO.shop'};
  const second = {...first,presellHost:'outro.shop'};
  assert.equal(setTrackHidden(storage, first, true), true);
  assert.equal(setTrackHidden(storage, second, true), true);
  assert.deepEqual(readHiddenTracks(storage), [trackIdentity(first), trackIdentity(second)]);
  assert.equal(setTrackHidden(storage, first, false), true);
  assert.deepEqual(readHiddenTracks(storage), [trackIdentity(second)]);
  values.set(HIDDEN_TRACKS_KEY, '{inválido');
  assert.equal(setTrackHidden(storage, first, true), false);
  assert.equal(values.get(HIDDEN_TRACKS_KEY), '{inválido');
});
