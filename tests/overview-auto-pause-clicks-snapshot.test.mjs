import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../src/overview/view.js', import.meta.url), 'utf8');
const fn = source.match(/function evaluateCampaignClicksWithoutSalePauseRule\([^\n]+/)[0];
const evaluate = runInNewContext(`(${fn})`, { autoPauseClicksWithoutSaleSettings: { clicks: 16 } });
const row = (overrides = {}) => ({ c: { apiSnapshotOnly: true }, campaignId: 'local', googleAdsCampaignAction: { campaignStatus: 'ENABLED', mappingStatus: 'mapped', managerCustomerId: '1234567890', customerId: '1234567891', campaignId: '12345', campaignName: 'Campanha' }, consolidatedTotals: { clicks: 24, observed: { clicks: 14 } }, ...overrides });

test('campanha somente snapshot com cliques observados e vínculo entra na prévia', () => {
  const result = evaluate({ rows: [row()] }, 16);
  assert.equal(result.candidates.length, 1);
  assert.equal(result.candidates[0].linked, true);
  assert.equal(result.candidates[0].clicks, 24);
});

test('proteções de status, histórico, ausência, limite e venda continuam aplicadas', () => {
  const rows = [row({c:{apiSnapshotOnly:true,_status:'historico'}}), row({googleAdsCampaignAction:{campaignStatus:'PAUSED'}}), row({consolidatedTotals:{clicks:24,observed:{clicks:0}}}), row({consolidatedTotals:{clicks:15,observed:{clicks:1}}}), row({hasDiarySale:true})];
  const result = evaluate({rows},16);
  assert.equal(result.candidates.length, 0);
  assert.equal(result.missingClicksCount, 1);
  assert.equal(result.protectedSales, 1);
  assert.equal(evaluate({rows:[row({googleAdsCampaignAction:{campaignStatus:'ENABLED'}})]},16).candidates[0].linked,false);
});

test('conversão consolidada protege campanha com 16 cliques mesmo sem marcador do Diário', () => {
  const protectedRow = row({hasDiarySale:false,consolidatedTotals:{clicks:16,conversions:2,observed:{clicks:5,conversions:2}}});
  const unprotectedRow = row({campaignId:'outra',consolidatedTotals:{clicks:16,conversions:0,observed:{clicks:5,conversions:2}}});
  const result = evaluate({rows:[protectedRow,unprotectedRow]},16);
  assert.equal(result.protectedSales,1);
  assert.deepEqual(Array.from(result.candidates, item => item.internalCampaignId),['outra']);
});

test('GuruMedia usa somente o resultado do Tracking na regra de cliques', () => {
  const withoutSale = row({campaignId:'sem',guruMediaPauseSales:'none',hasPauseSale:false,hasDiarySale:true,consolidatedTotals:{clicks:16,conversions:2,observed:{clicks:5}}});
  const withSale = row({campaignId:'vendida',guruMediaPauseSales:'sale',hasPauseSale:true});
  const unknown = row({campaignId:'pendente',guruMediaPauseSales:'unknown',hasPauseSale:true});
  const result = evaluate({rows:[withoutSale,withSale,unknown]},16);
  assert.deepEqual(Array.from(result.candidates, item => item.internalCampaignId),['sem']);
  assert.equal(result.protectedSales,1);
  assert.equal(result.missingTracking,1);
});

test('ClickBank também usa somente vendas atribuídas e bloqueia cobertura pendente', () => {
  const rows = [row({campaignId:'sem',guruMediaPauseSales:'other',pauseSalesStatus:'none',hasPauseSale:false,hasDiarySale:true,consolidatedTotals:{clicks:16,conversions:2,observed:{clicks:5}}}),row({campaignId:'vendida',guruMediaPauseSales:'other',pauseSalesStatus:'sale',hasPauseSale:true}),row({campaignId:'pendente',guruMediaPauseSales:'other',pauseSalesStatus:'unknown',hasPauseSale:true})];
  const result=evaluate({rows},16);
  assert.deepEqual(Array.from(result.candidates, item=>item.internalCampaignId),['sem']);
  assert.equal(result.protectedSales,1);
  assert.equal(result.missingTracking,1);
});
