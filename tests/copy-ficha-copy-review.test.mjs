import test from 'node:test';
import assert from 'node:assert/strict';
import { copyReviewConfirmedForJob, setCopyReviewConfirmedForJob } from '../src/copy-ficha/copy-ficha-deploy.mjs';

test('a confirmação é explícita e isolada por lote, e pode ser desmarcada',()=>{
  let data=JSON.stringify([{id:'one',targets:[]},{id:'two',targets:[]}]);
  const storage={getItem:()=>data,setItem:(_,v)=>{data=v}};
  assert.equal(copyReviewConfirmedForJob('one',{storage}),false);
  assert.equal(setCopyReviewConfirmedForJob('one',true,{storage,now:()=> '2026-11-29T12:00:00Z'}),true);
  assert.equal(copyReviewConfirmedForJob('one',{storage}),true);
  assert.equal(copyReviewConfirmedForJob('two',{storage}),false);
  assert.equal(JSON.parse(data)[0].copyReviewedAtUtc,'2026-11-29T12:00:00Z');
  assert.equal(setCopyReviewConfirmedForJob('one',false,{storage}),true);
  assert.equal(copyReviewConfirmedForJob('one',{storage}),false);
  assert.equal(setCopyReviewConfirmedForJob('missing',true,{storage}),false);
});