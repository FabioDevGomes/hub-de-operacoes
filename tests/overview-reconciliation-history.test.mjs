import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {reconciledGuruMediaDates} from '../src/overview/gurumedia-sales-projection.mjs';

test('a projeção da Visão geral preserva os valores diários usados na conciliação',()=>{
  const source=readFileSync(new URL('../src/index.template.html',import.meta.url),'utf8');
  const code=source.slice(source.indexOf('    function overviewModeRow('),source.indexOf('    function overviewProjectionContextCurrent('));
  const run=runInNewContext(`(${code.trim()})`,{totalsForMode:()=>({conversions:1}),manifestDates:()=>({d0:'2026-12-01'}),campaignZeroImpressionDays:()=>0,d0Totals:()=>({}),roiForTotals:()=>null,OverviewDomain:{profitForTotals:()=>null}});
  const history={byDate:{'2026-12-01':{conversions:1,commission:289.57}}};
  const row=run({c:{},history,sales:null},'consolidated');
  assert.equal(row.history,history);
  const sale={saleKey:'one',campaignDate:'2026-12-01',googleAdsStatus:'processed',currency:'USD',payoutAmount:'52'};
  assert.equal(reconciledGuruMediaDates([sale],new Map(Object.entries(row.history.byDate)),5.5912).has('2026-12-01'),true);
});
