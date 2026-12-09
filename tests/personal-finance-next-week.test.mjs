import {test} from 'node:test';
import assert from 'node:assert/strict';
import {dailyActualTargetUpdates,normalizeMonth} from '../src/personal-finance/personal-finance-domain.mjs';
const entry=(name,month='2026-12')=>({month_key:month,category_name:name,currency:'BRL',planned_amount:300,actual_amount:null});
test('primeira semana futura avança dia a dia, sem afetar demais despesas',()=>{
  const entries=[entry('Semana 1'),entry('Semana 2'),entry('Almoço e janta')];
  assert.equal(dailyActualTargetUpdates(entries,'2026-12',new Date(2026,10,28)).length,0);
  assert.deepEqual(dailyActualTargetUpdates(entries,'2026-12',new Date(2026,10,29)).map(x=>x.actual_amount),[42.86]);
  assert.deepEqual(dailyActualTargetUpdates(entries,'2026-12',new Date(2026,10,30)).map(x=>x.actual_amount),[85.71]);
  assert.equal(dailyActualTargetUpdates(entries,'2026-12',new Date(2026,11,1))[0].actual_amount,128.57);
  assert.equal(normalizeMonth({month_key:'2026-12',weekly_actual_targets_applied_on:'2026-11-30'}).weekly_actual_targets_applied_on,'2026-11-30');
});
test('virada de ano e datas anteriores ao início da semana',()=>{
  const entries=[entry('Semana 1','2027-01')];
  assert.equal(dailyActualTargetUpdates(entries,'2027-01',new Date(2026,11,26)).length,0);
  assert.equal(dailyActualTargetUpdates(entries,'2027-01',new Date(2026,11,27))[0].actual_amount,42.86);
});
