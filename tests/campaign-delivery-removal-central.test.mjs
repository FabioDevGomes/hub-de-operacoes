import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createExperimentalRepository } from '../scripts/central-isolada/repositorio-entrega-experimental.mjs';
import { CAMPAIGN_DELIVERY_STORAGE_KEY } from '../src/campaign-delivery/delivery-store.mjs';

test('remoção central aceita rascunho vinculado e preserva registro e histórico',async()=>{
 const db=new DatabaseSync(':memory:');
 const repo=createExperimentalRepository({database:db});
 const first=await repo.create(1,{offerKey:'1',offerName:'Oferta',productName:'Produto',countries:['US'],platformCode:'GM'});
 const id=first.result.id;
 db.exec('CREATE TABLE local_storage (key TEXT PRIMARY KEY,value TEXT NOT NULL); CREATE TABLE local_storage_history (key TEXT,revision INTEGER,previous_present INTEGER,previous_value TEXT,next_value TEXT)');
 db.prepare('INSERT INTO local_storage VALUES (?,?)').run(CAMPAIGN_DELIVERY_STORAGE_KEY,db.prepare('SELECT value FROM state WHERE id=1').get().value);
 const draft={schemaVersion:1,activeDraftId:'d',drafts:[{id:'d',createdAt:'2026-01-01',updatedAt:'2026-01-01',values:{__hub_campaign_delivery_source:{deliveryId:id}}}]};
 db.prepare('INSERT INTO local_storage VALUES (?,?)').run('hub.google-ads.campaign-creation.drafts:v1',JSON.stringify(draft));
 db.exec('BEGIN IMMEDIATE');
 const result=repo.deliveryInTransaction(first.version,'removeCuration',[id]);
 db.exec('COMMIT');
 assert.ok(result.result.removedAtUtc);
 assert.equal((await repo.list()).records.length,1);
 assert.equal(db.prepare('SELECT count(*) AS count FROM local_storage_history').get().count,1);
 assert.equal(JSON.parse(db.prepare('SELECT value FROM local_storage WHERE key=?').get('hub.google-ads.campaign-creation.drafts:v1').value).drafts[0].id,'d');
 db.close();
});
