import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const source=await readFile(new URL('../src/sidebar-component.js',import.meta.url),'utf8');
const css=await readFile(new URL('../src/sidebar-component.css',import.meta.url),'utf8');
function load(saved){
  const code=source.slice(source.indexOf('  const STORAGE_KEY'),source.indexOf('  function renderFrequentViewSettings'));
  const context=vm.createContext({localStorage:{getItem:()=>JSON.stringify(saved)}});
  vm.runInContext(code+'\nglobalThis.result={frequentViews,resolvedFrequentSlots};',context);
  return context.result;
}
test('mantém as seis posições salvas e abre duas posições automáticas',()=>{
  const pinnedSlots=['overview','preparer','tested','google-ads','time','copy'];
  const result=load({pinnedSlots,visits:{review:{count:5,sequence:1},radar:{count:3,sequence:2}}});
  assert.deepEqual(Array.from(result.frequentViews.pinnedSlots),[...pinnedSlots,'','']);
  assert.deepEqual(Array.from(result.resolvedFrequentSlots(),item=>item?.key),[...pinnedSlots,'review','radar']);
  assert.match(css,/grid-template-rows:\s*repeat\(4,\s*38px\)/);
});
test('conserva destinos fixados nas posições sete e oito',()=>{
  const pinnedSlots=['overview','preparer','tested','google-ads','time','copy','review','radar'];
  assert.deepEqual(Array.from(load({pinnedSlots}).resolvedFrequentSlots(),item=>item?.key),pinnedSlots);
});
