import {test} from 'node:test';
import assert from 'node:assert/strict';
import {getSalesReconciliation} from '../src/hub-mcp/sales-reconciliation-domain.mjs';

const key='7d65a86a-9678-4ac2-a01b-26a0fa002343';
const make=()=>({base:{campanhas:[{id:'a',nome_mcc:'Campanha A',conta_id:'1234567890',mcc_id:'m'}],mccs:[{id:'m',nome:'MCC'}],diario:[{campanha_id:'a',data:'2026-12-01',fontes:['google_ads_api'],celulas:{F:{value:1},P:{value:289.57}}}]},actions:new Map([['a',{campaignId:'42'}]]),billing:{available:true,rows:[{campaign_id:'a',sale_id:'aggregate',source:'mcc_conversion_aggregate',sale_date:'2026-12-01',conversion_count:1,value_brl:289.57},{source:'gurumedia_postback',source_ref:'gurumedia_postback:'+key,sale_date:'2026-12-01',value_usd:52}]},tracking:{available:true,snapshot:{savedAtUtc:'2026-12-03T10:00:00Z',report:{startDate:'2026-12-01',endDate:'2026-12-03',saleDetails:[{saleKey:key,conversionAtUtc:'2026-12-01T20:00:00Z',currency:'USD',payoutAmount:'52',googleAdsStatus:'processed'}]}},attributions:new Map([[key,{status:'matched',campaignId:'42',campaignName:'Campanha A'}]])}});

test('relaciona fontes sem expor IDs nem alterar dados',()=>{
  const input=make(),before=JSON.stringify(input.base),result=getSalesReconciliation(input,{campaign:{name:'Campanha A'},start_date:'2026-12-01',end_date:'2026-12-02'});
  assert.equal(result.google_ads_diary.daily_rows[0].conversions,1);
  assert.equal(result.tracking.records[0].google_ads_status,'processed');
  assert.equal(result.billing.records[1].tracking_reference,1);
  assert.equal(result.billing.records[1].association,'tracking_sale_key');
  assert.equal(JSON.stringify(result).includes(key),false);
  assert.equal(JSON.stringify(input.base),before);
});
test('preserva ausência e recusa campanha ambígua',()=>{
  const input=make();input.billing={available:false};input.tracking={available:false};
  const result=getSalesReconciliation(input,{campaign:{name:'Campanha A'}});
  assert.equal(result.billing.status,'unavailable');assert.equal(result.tracking.status,'unavailable');
  input.base.campanhas.push({...input.base.campanhas[0],id:'b'});
  assert.equal(getSalesReconciliation(input,{campaign:{name:'Campanha A'}}).ambiguous.length,1);
});
test('não atribui vendas de outra campanha nem declara cache incompleto como completo',()=>{
  const input=make();input.tracking.attributions.set(key,{status:'matched',campaignId:'43',campaignName:'Campanha A'});
  const result=getSalesReconciliation(input,{campaign:{name:'Campanha A'}});
  assert.equal(result.tracking.records.length,0);assert.equal(result.billing.records.length,1);
  delete input.tracking.snapshot.report.saleDetails;
  assert.equal(getSalesReconciliation(input,{campaign:{name:'Campanha A'}}).tracking.status,'details_unavailable');
});
test('alerta cobertura parcial e limitações do período por recebimento',()=>{
  const input=make();input.tracking.snapshot.report.startDate='2026-12-03';
  const result=getSalesReconciliation(input,{campaign:{name:'Campanha A'},start_date:'2026-12-01',end_date:'2026-12-03'});
  assert.equal(result.tracking.coverage_status,'partial');assert.match(result.warnings[0],/Parte do período solicitado/);
  input.tracking.snapshot.report.startDate='2026-12-01';input.tracking.snapshot.report.saleDetailsTruncated=true;
  const covered=getSalesReconciliation(input,{campaign:{name:'Campanha A'},start_date:'2026-12-01',end_date:'2026-12-03'});
  assert.equal(covered.tracking.coverage_status,'within_receipt_range');assert.match(covered.warnings[0],/postbacks/);assert.match(covered.warnings[1],/truncados/);
  assert.equal(getSalesReconciliation(input,{campaign:{name:'Campanha A'}}).tracking.coverage_status,'unknown');
});
test('retorna atribuição histórica da campanha fora do relatório sem revelar chave ou atribuir outra campanha',()=>{
  const input=make();input.tracking.snapshot.report.saleDetails=[];
  input.tracking.historicalAttributions=[{saleKey:key,campaignAttribution:{status:'matched',campaignId:'42',campaignName:'Campanha A'},sale:{conversionAtUtc:'2026-12-01T20:00:00Z',receivedAtUtc:'2026-12-01T20:01:00Z'},savedAtUtc:'2026-12-02T00:00:00Z'},{saleKey:'outro',campaignAttribution:{status:'matched',campaignId:'43',campaignName:'Campanha A'},sale:{conversionAtUtc:'2026-12-01T20:00:00Z'}}];
  const result=getSalesReconciliation(input,{campaign:{name:'Campanha A'},start_date:'2026-12-01',end_date:'2026-12-03'});
  assert.equal(result.tracking.historical_attributions.records.length,1);
  assert.equal(result.tracking.historical_attributions.records[0].in_current_report,false);
  assert.equal(result.tracking.historical_attributions.records[0].received_at_utc,'2026-12-01T20:01:00Z');
  assert.equal(result.tracking.historical_attributions.records[0].billing_match.count,1);
  assert.equal(result.tracking.historical_attributions.records[0].billing_match.records[0].campaign_link,'unlinked');
  assert.equal(result.tracking.historical_attributions.records[0].billing_match.records[0].currency_usd,52);
  assert.equal(JSON.stringify(result).includes(key),false);
});
