import test from 'node:test';
import assert from 'node:assert/strict';
import {listCampaignsByPeriod} from '../src/hub-mcp/campaign-analysis-domain.mjs';

test('lista todas as campanhas com diário no período, com paginação e sem alterar a base',()=>{
  const base={campanhas:[{id:'1',nome_mcc:'A',conta_id:'1234',status:'pausada'},{id:'2',nome_mcc:'B',conta_id:'5678',status:'ativa'},{id:'3',nome_mcc:'C'}],diario:[{campanha_id:'1',data:'2026-12-01'},{campanha_id:'2',data:'2026-12-04'},{campanha_id:'3',data:'2026-11-01'}]};
  const original=JSON.stringify(base),first=listCampaignsByPeriod(base,{start_date:'2026-12-01',end_date:'2026-12-04',limit:1}),last=listCampaignsByPeriod(base,{start_date:'2026-12-01',end_date:'2026-12-04',limit:1,offset:first.next_offset});
  assert.equal(first.total_matches,2);assert.equal(first.campaigns[0].campaign_name,'A');assert.equal(last.campaigns[0].campaign_name,'B');assert.equal(last.next_offset,null);assert.equal(JSON.stringify(base),original);
  assert.throws(()=>listCampaignsByPeriod(base,{start_date:'2026-12-05',end_date:'2026-12-04'}));
});
