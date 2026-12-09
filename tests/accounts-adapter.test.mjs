import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';

const source = readFileSync(new URL('../src/index.template.html',import.meta.url),'utf8');
const cpaView = readFileSync(new URL('../src/cpa/view.js',import.meta.url),'utf8');
const functionLine = name => {
  const line = (name==='cpaSelect'?cpaView:source).split('\n').find(value=>value.trimStart().startsWith('function '+name+'('));
  assert.ok(line,'Hub adapter function missing: '+name);
  return line;
};
const escape = value => String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

test('CPA selects remain self-contained after extracting the Accounts select renderer',()=>{
  const select={innerHTML:'',value:''};
  const context=vm.createContext({$:()=>select,esc:escape});
  vm.runInContext(functionLine('cpaSelect')+';this.select=cpaSelect',context);
  assert.equal(context.select('#synthetic',['Option 10','Option 2','Option 2','<unsafe>'],'Option 2','All'),'Option 2');
  assert.equal((select.innerHTML.match(/value="Option 2"/g)||[]).length,1);
  assert.ok(select.innerHTML.indexOf('Option 2')<select.innerHTML.indexOf('Option 10'));
  assert.ok(select.innerHTML.includes('&lt;unsafe&gt;'));
  assert.equal(context.select('#synthetic',[],'Option 2','All'),'all','a removed selection must fall back safely');
});

test('Accounts adapter preserves observed history and replaces, not duplicates, same-day D0',()=>{
  const d0={date:'2026-01-02',investment:5,impressions:0,clicks:null,conversions:0,commission:null};
  const context=vm.createContext({state:{googleAdsSourceMode:'manifest'},d0Totals:()=>d0,derivedContext:()=>({latestSnapshots:{dates:[]},snapshotsByCampaignName:new Map()})});
  vm.runInContext([functionLine('googleAdsApiFieldsByDate'),functionLine('accountCampaignTotals')].join('\n')+';this.totals=accountCampaignTotals',context);
  const history={
    observed:{investment:true,impressions:true,clicks:false,conversions:true,commission:false},
    investment:20,impressions:30,clicks:0,conversions:2,commission:0,
    byDate:{'2026-01-02':{investment:8,impressions:10,clicks:0,conversions:1,commission:0}}
  };
  const before=JSON.stringify(history);
  assert.deepEqual(JSON.parse(JSON.stringify(context.totals({},history))),{investment:17,impressions:20,clicks:null,conversions:1,commission:null});
  assert.equal(JSON.stringify(history),before);
  assert.equal(context.totals({},null),d0);
});



test('Accounts replaces both latest snapshot dates, preserving older days and absence',()=>{
  const context=vm.createContext({window:{}});
  vm.runInContext(readFileSync(new URL('../src/overview-domain.js',import.meta.url),'utf8'),context);
  const rows=[{date:'2026-10-01',period:'d1',present:true,investment:20,commission:40,conversions:1},{date:'2026-10-02',period:'d0',present:true,investment:10,commission:0,conversions:0}];
  context.OverviewDomain=context.window.OverviewDomain;
  context.derivedContext=()=>({latestSnapshots:{dates:rows.map(row=>row.date)},snapshotsByCampaignName:new Map([['captured',rows]])});
  const history={investment:150,commission:150,conversions:6,observed:{investment:3,commission:3,conversions:3},byDate:{'2026-09-30':{investment:50,commission:50,conversions:2},'2026-10-01':{investment:50,commission:50,conversions:2},'2026-10-02':{investment:50,commission:50,conversions:2}}};
  context.state={googleAdsSourceMode:'manifest'};
  vm.runInContext([functionLine('googleAdsApiFieldsByDate'),functionLine('accountCampaignTotals')].join('\n')+';this.totals=accountCampaignTotals',context);
  const totals=context.totals({nome_campanha_exato:'Captured'},history);
  assert.equal(totals.investment,80);assert.equal(totals.commission,90);assert.equal(totals.conversions,3);
  assert.equal(context.totals({nome_campanha_exato:'Missing'},history).investment,50);
  assert.equal(history.investment,150);
});
