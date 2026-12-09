import test from 'node:test';
import assert from 'node:assert/strict';
import { syncClickBankPauseSales, startClickBankPauseAutoSync } from '../src/tracking/clickbank-pause-auto-sync.mjs';

test('sincroniza todas as páginas e salva uma única fotografia completa', async () => {
  const pages = [{schemaVersion:4,snapshotMaxId:'2',generatedAtUtc:'2026-12-06T12:00:00Z',nextAfterId:'1',hasMore:true,sales:[{transactionId:'1'}]}, {schemaVersion:4,snapshotMaxId:'2',nextAfterId:'2',hasMore:false,sales:[{transactionId:'2'}]}];
  let written;
  const result = await syncClickBankPauseSales({token:'token',fetchPage:async()=>pages.shift(),save:async(sales,metadata)=>{written={sales,metadata}}});
  assert.equal(result.count,2);
  assert.equal(written.metadata.campaignAttributionComplete,true);
  assert.deepEqual(written.sales.map(s=>s.transactionId),['1','2']);
});

test('falha ou duplicidade não salva fotografia parcial', async () => {
  let saves=0;
  const first={schemaVersion:4,snapshotMaxId:'2',generatedAtUtc:'2026-12-06T12:00:00Z',nextAfterId:'1',hasMore:true,sales:[{transactionId:'1'}]};
  let page=0;
  await assert.rejects(syncClickBankPauseSales({token:'token',fetchPage:async()=>{if(page++)throw new Error('falha');return first},save:async()=>saves++}));
  assert.equal(saves,0);
});

test('consulta automática usa trava e não repete sincronização recente', async () => {
  let synced=0,scheduled=0;
  const done = new Promise(resolve=>{
    startClickBankPauseAutoSync({locks:{request:async(_name,_opts,fn)=>fn({})},readToken:()=>({token:'token'}),readCache:async()=>({metadata:{lastSyncedAtUtc:'2026-12-06T12:00:00Z'}}),now:()=>Date.parse('2026-12-06T12:00:30Z'),sync:async()=>synced++,schedule:()=>{scheduled++;resolve();return 1}});
  });
  await done;
  assert.equal(synced,0);
  assert.equal(scheduled,1);
});
