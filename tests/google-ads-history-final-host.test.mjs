import {test} from 'node:test';
import assert from 'node:assert/strict';
import {historyFinalHostResult} from '../src/google-ads/google-ads-history-final-host.mjs';
const now=Date.parse('2026-11-28T12:00:00Z');
const change={managerCustomerId:'1111111111',customerId:'2222222222',campaignId:'123'};
const account={managerCustomerId:'1111111111',customerId:'2222222222',refreshedAtUtc:'2026-11-28T10:00:00Z',rows:[{campaignId:'123',campaignStatus:'ENABLED',adStatus:'ENABLED',hostnames:['one.example.com','two.example.com']}]};
test('associa todos os domínios pela conta, MCC e ID exatos',()=>{const result=historyFinalHostResult({accounts:[account]},change,now);assert.equal(result.status,'found');assert.deepEqual(result.hosts,['one.example.com','two.example.com']);assert.equal(historyFinalHostResult({accounts:[account]},{...change,campaignId:'999'},now).status,'not_found')});
test('distingue consulta ausente, vencida, futura e identidade divergente',()=>{assert.equal(historyFinalHostResult(null,change,now).status,'unavailable');assert.equal(historyFinalHostResult({accounts:[{...account,refreshedAtUtc:'2026-11-27T10:00:00Z'}]},change,now).status,'expired');assert.equal(historyFinalHostResult({accounts:[{...account,refreshedAtUtc:'2026-11-29T10:00:00Z'}]},change,now).status,'unavailable');assert.equal(historyFinalHostResult({accounts:[account]},{...change,managerCustomerId:'3333333333'},now).status,'unavailable')});
test('não usa anúncios pausados ou resultados de contas ambíguas',()=>{const paused={...account,rows:[{...account.rows[0],adStatus:'PAUSED'}]};assert.equal(historyFinalHostResult({accounts:[paused]},change,now).status,'not_found');assert.equal(historyFinalHostResult({accounts:[account,account]},change,now).status,'unavailable')});
