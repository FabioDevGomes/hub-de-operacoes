import {test} from 'node:test';
import assert from 'node:assert/strict';
import {retainRecentInactiveRecommendations} from '../src/google-ads/google-ads-recommendations.mjs';
const now=Date.parse('2026-12-02T12:00:00Z');
test('retém ativas e inativas recentes e remove somente inativas há 2 dias',()=>{
 const rows=[{active:true,lastSeen:'2020-01-01'},{active:false,lastSeen:'2026-11-30T12:00:00Z'},{active:false,lastSeen:'2026-11-30T12:00:01Z'},{active:false,lastSeen:'invalid'},{active:null,lastSeen:'2020-01-01'}];
 assert.deepEqual(retainRecentInactiveRecommendations(rows,now),[rows[0],rows[2],rows[3],rows[4]]);
 assert.equal(rows.length,5);
});
test('rejeita dados inesperados sem modificar nada',()=>{assert.throws(()=>retainRecentInactiveRecommendations(null,now));assert.throws(()=>retainRecentInactiveRecommendations([],NaN));});
