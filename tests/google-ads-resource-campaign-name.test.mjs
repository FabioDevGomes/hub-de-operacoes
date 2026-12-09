import {test} from 'node:test';
import assert from 'node:assert/strict';
import {firstResourceCampaignName} from '../src/google-ads/google-ads-resource-campaign-name.mjs';

test('seleciona a menor numeração da conta sem depender da ordem do lote',()=>{
 const name=n=>`04/12 - VL Plus Active Vital Spray ${n} (GM-BB-DE/AT/CH) 30% - U$ 85.00`;
 const rows=[{customerId:'7617569737',campaignName:name('14')},{customerId:'4404265713',campaignName:name('01')},{customerId:'7617569737',campaignName:name('13')}];
 assert.equal(firstResourceCampaignName(rows,'761-756-9737'),name('13'));
 assert.equal(firstResourceCampaignName(rows,'4404265713'),name('01'));
 assert.equal(firstResourceCampaignName(rows,'1111111111'),'');
});
test('não escolhe nomes sem numeração reconhecível',()=>{
 assert.equal(firstResourceCampaignName([{customerId:'1',campaignName:'campanha sem identificação'}],'1'),'');
});
