import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('../src/overview/view.js',import.meta.url),'utf8');
const start=source.indexOf('    function evaluateMinimumProductPauseRule(');
const end=source.indexOf('\n    }',start)+6;
assert.ok(start>=0&&end>start);
const context=vm.createContext({
  savedCaptureSnapshots:snapshot=>snapshot.apiCaptureSnapshots,
  campaignActionOverrides:new Map(),
  readPersistedCampaignActionStatusOverride:()=>null,
  candidateHasUnrefreshedPause:()=>false,
  referenceMarket:()=> 'US',
});
const evaluate=vm.runInContext('('+source.slice(start,end)+')',context);
const settings={referenceImpressions:4,referenceClicks:1,competitorMinImpressions:4,maxPausesPerProductPerSnapshot:1};
function fixture(){
  const makeRow=(id,impressions,clicks)=>({campaignId:id,productKey:'venus',identity:{name:id,product:'Venus'},consolidatedTotals:{impressions,clicks,observed:{impressions:1,clicks:1}}});
  const makeCampaign=(id,n)=>({campaignInternalId:id,campaignId:String(n),campaignName:id,campaignStatus:'ENABLED',mappingStatus:'mapped',metricsAvailable:true,impressions:1,clicks:0});
  return {rows:[makeRow('ref',22,3),makeRow('other',10,0)],apiCaptureSnapshots:[{id:'capture',completedAtUtc:'2026-11-29T12:00:00Z',accounts:[{managerCustomerId:'1234567890',customerId:'0987654321',date:'2026-11-29',queryComplete:true,configurationComplete:true,campaigns:[makeCampaign('ref',1),makeCampaign('other',2)]}]}]};
}
test('reference and competitor use consolidated totals even when D0 totals are below thresholds',()=>{
  const result=evaluate(fixture(),settings);
  assert.equal(result.proximity[0].referenceInternalCampaignId,'ref');
  assert.equal(result.proximity[0].referenceImpressions,22);
  assert.equal(result.candidates[0].internalCampaignId,'other');
  assert.equal(result.candidates[0].competitorImpressions,10);
  assert.equal(result.candidates[0].referenceDailyImpressions,1);
  assert.equal(result.candidates[0].referenceDailyDate,'2026-11-29');
});
test('missing consolidated observations block the group instead of treating them as zero',()=>{
  const snapshot=fixture();snapshot.rows[1].consolidatedTotals.observed.clicks=0;
  const result=evaluate(snapshot,settings);
  assert.equal(result.candidates.length,0);
  assert.equal(result.blockedProducts,1);
});
test('a competitor with a diary sale remains protected',()=>{
  const snapshot=fixture();snapshot.rows[1].hasDiarySale=true;
  const result=evaluate(snapshot,settings);
  assert.equal(result.candidates.length,0);
  assert.equal(result.protectedSales,1);
});
test('equal consolidated impressions select the lower Google Ads campaign ID',()=>{
  const snapshot=fixture();
  snapshot.rows[1].consolidatedTotals={impressions:22,clicks:2,observed:{impressions:1,clicks:1}};
  const result=evaluate(snapshot,settings);
  assert.equal(result.proximity[0].referenceCampaignId,'1');
  assert.equal(result.candidates[0].campaignId,'2');
});
test('an incomplete latest account blocks the group despite valid consolidated totals',()=>{
  const snapshot=fixture();snapshot.apiCaptureSnapshots[0].accounts[0].queryComplete=false;
  const result=evaluate(snapshot,settings);
  assert.equal(result.candidates.length,0);
  assert.equal(result.blockedProducts,1);
});
test('a same-day impression decrease uses the latest D0 reading without blocking otherwise eligible campaigns',()=>{
  const snapshot=fixture(),account=snapshot.apiCaptureSnapshots[0].accounts[0];
  snapshot.apiCaptureSnapshots=[
    {...snapshot.apiCaptureSnapshots[0],id:'capture-early',completedAtUtc:'2026-11-29T12:00:00Z',accounts:[{...account,campaigns:account.campaigns.map(campaign=>({...campaign,impressions:20}))}]},
    {...snapshot.apiCaptureSnapshots[0],id:'capture-late',completedAtUtc:'2026-11-29T13:00:00Z',accounts:[{...account,campaigns:account.campaigns.map(campaign=>({...campaign,impressions:8}))}]},
  ];
  const result=evaluate(snapshot,settings);
  assert.equal(result.blockedProducts,0);
  assert.equal(result.candidates[0].internalCampaignId,'other');
});
test('a same-day impression decrease does not itself pause a campaign below the current consolidated minimum',()=>{
  const snapshot=fixture(),account=snapshot.apiCaptureSnapshots[0].accounts[0];
  snapshot.rows[1].consolidatedTotals.impressions=3;
  snapshot.apiCaptureSnapshots=[
    {...snapshot.apiCaptureSnapshots[0],id:'capture-early',completedAtUtc:'2026-11-29T12:00:00Z',accounts:[{...account,campaigns:account.campaigns.map(campaign=>({...campaign,impressions:20}))}]},
    {...snapshot.apiCaptureSnapshots[0],id:'capture-late',completedAtUtc:'2026-11-29T13:00:00Z',accounts:[{...account,campaigns:account.campaigns.map(campaign=>({...campaign,impressions:2}))}]},
  ];
  const result=evaluate(snapshot,settings);
  assert.equal(result.blockedProducts,0);
  assert.equal(result.candidates.length,0);
});
