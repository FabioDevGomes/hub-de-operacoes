import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

test('cliques novos não desaparecem quando outra campanha perde cliques', async () => {
  const context=vm.createContext({window:{},structuredClone});
  vm.runInContext(await readFile(new URL('../src/database.js',import.meta.url),'utf8'),context);
  const database=context.window.CampaignDatabase;
  const account=(clicks)=>({managerCustomerId:'1111111111',customerId:'2222222222',date:'2026-12-04',queryComplete:true,scope:'ALL',configurationComplete:true,campaigns:clicks.map((n,i)=>({campaignId:String(i+1),metricsAvailable:true,clicks:n,impressions:10,costMicros:1000000}))});
  const old={id:'old',periodType:'D0',completedAtUtc:'2026-12-04T20:00:00Z',accountCount:1,accounts:[account([4,2])]};
  const current={id:'new',periodType:'D0',completedAtUtc:'2026-12-04T21:00:00Z',accountCount:1,accounts:[account([5,1])]};
  const row=(before,after)=>({managerCustomerId:'1111111111',customerId:'2222222222',date:'2026-12-04',fields:[{key:'clicks',before,after}]});
  const result=database.googleAdsCaptureHistoryClickDetails({id:'new',periodType:'D0',changes:[row(4,5),row(2,1)]},[old,current],[]);
  assert.ok(result);assert.equal(result.delta,1);assert.equal(result.increased,1);assert.equal(result.decreased,1);assert.equal(result.netDelta,0);
});
