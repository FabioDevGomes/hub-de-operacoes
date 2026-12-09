import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const context=vm.createContext({window:{}});
vm.runInContext(await readFile(new URL('../src/overview/auto-pause-sequence.js',import.meta.url),'utf8'),context);
const {run}=context.window.OverviewAutoPauseSequence;
function fixture(){
  const calls=[],api={negativeEnabled:()=>true,productEnabled:()=>true,referenceEnabled:()=>true,ageEnabled:()=>true,zeroEnabled:()=>true,clicksEnabled:()=>true,latestCaptureId:()=> 'new',readProductBaseline:()=> 'old',recordProductBaseline:id=>calls.push('baseline:'+id),manualProductReevaluation:()=>false,runNegative:async()=>calls.push('negative'),runRule:async(_,options)=>calls.push(options.rule)};
  for(const name of ['Product','Reference','Age','Zero','Clicks'])api['evaluate'+name]=()=>({candidates:[],latestSnapshotId:'new',blockedProducts:0,pausedProducts:0});
  return{api,calls};
}
test('rules execute sequentially in their existing order',async()=>{const {api,calls}=fixture();await run({},api);assert.deepEqual(calls,['negative','product_performance','reference_competitor','campaign_age','campaign_zero_impressions','clicks_without_sale'])});
test('first capture establishes baseline and does not pause product rule',async()=>{const {api,calls}=fixture();api.readProductBaseline=()=>'';await run({},api);assert.deepEqual(calls,['negative','baseline:new','reference_competitor','campaign_age','campaign_zero_impressions','clicks_without_sale'])});
test('failed rule interrupts subsequent evaluations',async()=>{const {api,calls}=fixture();api.runRule=async(_,options)=>{calls.push(options.rule);throw Error('failed')};await assert.rejects(run({},api),/failed/);assert.deepEqual(calls,['negative','product_performance'])});
test('unchanged capture skips product unless manually requested',async()=>{const {api,calls}=fixture();api.readProductBaseline=()=> 'new';await run({},api);assert.equal(calls.includes('product_performance'),false);api.manualProductReevaluation=()=>true;await run({},api);assert.equal(calls.filter(item=>item==='product_performance').length,1)});
test('disabled rules do not evaluate or execute',async()=>{const {api,calls}=fixture();api.negativeEnabled=api.productEnabled=api.referenceEnabled=api.ageEnabled=api.zeroEnabled=api.clicksEnabled=()=>false;await run({},api);assert.deepEqual(calls,[])});
test('extracted sequence matches the previous orchestration across enabled rules and reference states',async()=>{
  async function previous(snapshot,api){
    const negative=api.negativeEnabled()?api.runNegative():Promise.resolve(true);
    await Promise.resolve(negative).then(async()=>{
      if(api.productEnabled()){const id=api.latestCaptureId(snapshot),baseline=api.readProductBaseline();if(id&&!baseline)api.recordProductBaseline(id,snapshot);else if(id&&(id!==baseline||api.manualProductReevaluation())){const result=api.evaluateProduct(snapshot);await api.runRule(result.candidates,{rule:'product_performance',snapshotId:id,blockedProducts:result.blockedProducts})}}
      if(api.referenceEnabled()){const result=api.evaluateReference(snapshot);await api.runRule(result.candidates,{rule:'reference_competitor',snapshotId:result.latestSnapshotId,blockedProducts:result.blockedProducts,pausedProducts:result.pausedProducts})}
      if(api.ageEnabled()){const result=api.evaluateAge(snapshot);await api.runRule(result.candidates,{rule:'campaign_age'})}
      if(api.zeroEnabled()){const result=api.evaluateZero(snapshot);await api.runRule(result.candidates,{rule:'campaign_zero_impressions'})}
      if(api.clicksEnabled()){const result=api.evaluateClicks(snapshot);await api.runRule(result.candidates,{rule:'clicks_without_sale'})}
    });
  }
  for(let mask=0;mask<64;mask++)for(const baseline of ['', 'old','new'])for(const manual of [false,true]){
    const make=()=>{const f=fixture(),names=['negative','product','reference','age','zero','clicks'];for(let i=0;i<names.length;i++)f.api[names[i]+'Enabled']=()=>Boolean(mask&(1<<i));f.api.readProductBaseline=()=>baseline;f.api.manualProductReevaluation=()=>manual;return f};
    const old=make(),current=make();await previous({},old.api);await run({},current.api);assert.deepEqual(current.calls,old.calls,`mask=${mask}, baseline=${baseline}, manual=${manual}`);
  }
});
