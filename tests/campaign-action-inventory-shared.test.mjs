import {test} from 'node:test';
import assert from 'node:assert/strict';
import '../src/overview/campaign-action-inventory.js';

test('associa somente configuração completa à campanha e conta exatas',()=>{
  const base={campanhas:[{id:'c',conta_id:'1234567890',mcc_id:'1234567891'}],mccs:[],google_ads_api_daily_captures:[{captureSchemaVersion:2,customerId:'1234567890',managerCustomerId:'1234567891',configuration:{complete:true,campaigns:[{mappingStatus:'mapped',campaignInternalId:'c',campaignId:'123',campaignName:'Oferta'}]}}]};
  const domain={mccNameForCampaign:()=>''};
  assert.equal(globalThis.CampaignActionInventory.build(base,domain).get('c').campaignId,'123');
  const wrong={...base,campanhas:[{...base.campanhas[0],conta_id:'1111111111'}]};
  assert.equal(globalThis.CampaignActionInventory.build(wrong,domain).size,0);
});
