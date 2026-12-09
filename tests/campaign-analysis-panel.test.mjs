import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const source=await readFile(new URL('../src/product-diary/analysis-panel.js',import.meta.url),'utf8');
const context={};vm.runInNewContext(source,context);
test('agrega cliques por dispositivo e preserva período do relatório',()=>{
  const data=context.CampaignAnalysisPanel.deviceSummary({date_from:'2026-11-01',date_to:'2026-11-25',rows:[{device:'MOBILE',clicks:2},{device:'MOBILE',clicks:3},{device:'DESKTOP',clicks:0}]});
  assert.equal(data.total,5);assert.equal(data.items[0].clicks,5);assert.equal(data.items[1].clicks,0);assert.equal(data.end,'2026-11-25');
});
test('dados ausentes ou inválidos não viram zero',()=>{
  assert.equal(context.CampaignAnalysisPanel.deviceSummary(null),null);
  assert.equal(context.CampaignAnalysisPanel.deviceSummary({rows:[{device:'MOBILE',clicks:'inválido'}]}),null);
  assert.equal(context.CampaignAnalysisPanel.deviceSummary({rows:[{device:'MOBILE',clicks:null}]}),null);
});
test('resumo não altera o relatório original',()=>{const report={date_from:'2026-11-01',date_to:'2026-11-25',rows:[{device:'MOBILE',clicks:2}]};const before=JSON.stringify(report);context.CampaignAnalysisPanel.deviceSummary(report);assert.equal(JSON.stringify(report),before)});
test('termos mostram horário da consulta e distinguem ausência de horário',()=>{
  const element=()=>({children:[],style:{},append(...items){this.children.push(...items)},replaceChildren(){this.children=[]},setAttribute(){}});
  context.document={createElement:element,createTextNode:text=>({textContent:text})};
  const target=element();
  context.CampaignAnalysisPanel.renderTerms(target,[], '2026-11-19','2026-11-26','2026-11-26T16:33:09Z');
  assert.match(target.children[1].textContent,/26\/11\/2026, 13:33 \(Brasília\)/);
  context.CampaignAnalysisPanel.renderTerms(target,[], '2026-11-19','2026-11-26',null);
  assert.match(target.children[1].textContent,/horário indisponível/);
});
test('quadro de limite usa dados consolidados e exibe indisponibilidade',()=>{
  const element=()=>({children:[],style:{},append(...items){this.children.push(...items)},replaceChildren(){this.children=[]},setAttribute(key,value){this[key]=value}});
  context.document={createElement:element};const target=element();
  context.CampaignAnalysisPanel.renderBudget(target,{limit:430.10,investment:297.43,remaining:132.67,payout:150,payoutCurrency:'USD',exchangeRate:5.7346,commissionTestPercent:50});
  assert.match(target.children[2].textContent,/297,43/);assert.match(target.children[2].textContent,/132,67/);assert.match(target.children[4].textContent,/69,2%/);assert.match(target.children[4].textContent,/50%/);
  context.CampaignAnalysisPanel.renderBudget(target,null);assert.match(target.children[1].textContent,/indisponível/);
});
