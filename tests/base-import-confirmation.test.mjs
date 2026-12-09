import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source=await readFile(new URL('../src/overview/base-import-confirmation.js',import.meta.url),'utf8');
const html=await readFile(new URL('../src/index.template.html',import.meta.url),'utf8');
const context=vm.createContext({});vm.runInContext(source,context);
function dialog(){
  let listener=null;
  return {open:false,returnValue:'',addEventListener(type,fn){assert.equal(type,'close');listener=fn},removeEventListener(){listener=null},showModal(){this.open=true},close(value){this.returnValue=value;this.open=false;const fn=listener;listener=null;fn?.()}};
}
test('substituição exige confirmação explícita; cancelar e Escape não autorizam',async()=>{
  for(const [value,expected] of [['confirm',true],['cancel',false],['',false]]){
    const element=dialog(),result=context.HubBaseImportConfirmation.confirmReplacement(element);
    assert.equal(element.open,true);element.close(value);assert.equal(await result,expected);
  }
  assert.equal(await context.HubBaseImportConfirmation.confirmReplacement(null),false);
});
test('o carregamento aguarda o diálogo antes de substituir a base',()=>{
  assert.match(html,/if\(state\.database\?\.diario\?\.length&&\!\(await HubBaseImportConfirmation\.confirmReplacement/);
  assert.match(html,/<dialog id="baseImportConfirm"/);
  assert.doesNotMatch(html,/confirm\('Esta operação substituirá a base local atual/);
});
