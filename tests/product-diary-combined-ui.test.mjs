import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

test('selecionar CPA não envia operação e habilita apenas execução correspondente',async()=>{
  const source=await readFile(new URL('../src/product-diary/view.js',import.meta.url),'utf8');
  const start=source.indexOf('    let combinedBusy='),end=source.indexOf('    function renderSales(',start);
  assert.ok(start>=0&&end>start);
  let handler,stopped=0;
  const pick={dataset:{productCpaAdjust:'increase',productCpaStep:'4'},disabled:false,setAttribute(name,value){this[name]=value}};
  const buttons={increase:{disabled:true},decrease:{disabled:true}};
  const feedback={textContent:''};
  const panel={hidden:false,addEventListener(type,fn,capture){assert.equal(type,'click');assert.equal(capture,true);handler=fn},querySelector(selector){if(selector.includes('increase'))return buttons.increase;if(selector.includes('decrease'))return buttons.decrease;return feedback},querySelectorAll(selector){return selector.includes('cpa-adjust="increase"')?[pick]:[]}};
  const sandbox=vm.createContext({$:()=>panel,hasCampaignCpaAdjustment:true,hasCampaignBudgetAdjustment:true});
  vm.runInContext(source.slice(start,end),sandbox);
  await handler({target:{closest:()=>pick},stopPropagation(){stopped++},stopImmediatePropagation(){stopped++}});
  assert.equal(stopped,2);
  assert.equal(pick['aria-pressed'],'true');
  assert.equal(buttons.increase.disabled,false);
  assert.equal(buttons.decrease.disabled,true);
});
