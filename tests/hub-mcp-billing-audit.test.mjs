import {test} from 'node:test';
import assert from 'node:assert/strict';
import {getBillingAudit} from '../src/hub-mcp/billing-audit-domain.mjs';

const fixture=()=>({base:{campanhas:[{id:'a',nome_mcc:'Campanha A',conta_id:'1234567890',mcc_id:'m'}],mccs:[{id:'m',nome:'MCC'}],diario:[]},sales:[{sale_id:'secret',campaign_id:'a',source:'mcc_conversion_aggregate',active:false,sale_date:'2026-12-03'},{sale_id:'other',campaign_id:'b'}],audit:[{entity:'sale',entity_id:'secret',created_at:'2026-12-05T09:00:00Z',action:'updated',changes:[{field:'conversion_count',old_value:1,new_value:0},{field:'mcc_match_aggregate_id',old_value:null,new_value:'secret'},{field:'account',new_value:'private'}]},{entity:'sale',entity_id:'other',created_at:'2026-12-05T09:00:00Z',action:'ignored'}]});
const args={campaign:{name:'Campanha A'},start_date:'2026-12-05',end_date:'2026-12-05'};
test('consulta apenas campanha e período, preserva alterações e não expõe identificadores',()=>{const input=fixture(),before=JSON.stringify(input),out=getBillingAudit(input,args);assert.equal(out.total_events,1);assert.equal(out.events[0].changes[0].old_value,1);assert.equal(out.events[0].changes[1].new_value,true);assert.ok(!JSON.stringify(out).includes('secret'));assert.ok(!JSON.stringify(out).includes('private'));assert.equal(JSON.stringify(input),before)});
test('mostra indisponibilidade e recusa períodos inválidos',()=>{const input=fixture();input.audit=null;assert.equal(getBillingAudit(input,args).status,'unavailable');assert.throws(()=>getBillingAudit(fixture(),{...args,start_date:'2026-02-30'}));});
