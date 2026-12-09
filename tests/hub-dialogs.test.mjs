import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const source=await readFile(new URL('../src/hub-dialogs.js',import.meta.url),'utf8');
function setup(){
  const body={children:[],append(element){this.children.push(element)}};
  class Element{
    constructor(tag){this.tag=tag;this.children=[];this.listeners={};this.returnValue='';this.textContent=''}
    setAttribute(){} append(...items){this.children.push(...items)}
    addEventListener(name,handler){this.listeners[name]=handler}
    showModal(){this.open=true} close(value=''){this.returnValue=value;this.listeners.close()}
    remove(){body.children=body.children.filter(element=>element!==this)}
  }
  const context=vm.createContext({document:{body,createElement:tag=>new Element(tag)}});vm.runInContext(source,context);
  return {dialogs:context.HubDialogs,body};
}
test('confirmação interna bloqueia ação até a resposta e cancela em Escape',async()=>{
  const {dialogs,body}=setup();
  const first=dialogs.confirm('Confirmar\n<conteúdo>');
  assert.equal(body.children.length,1);
  assert.equal(body.children[0].children[1].textContent,'Confirmar\n<conteúdo>');
  assert.equal(await dialogs.confirm('duplicada'),false);
  body.children[0].close('');assert.equal(await first,false);
  const second=dialogs.confirm('Confirmar?');body.children[0].close('confirm');
  assert.equal(await second,true);assert.equal(body.children.length,0);
});
test('aviso interno não precisa de uma confirmação nativa',async()=>{
  const {dialogs,body}=setup();const result=dialogs.alert('Aviso');
  assert.equal(body.children[0].children[0].textContent,'Aviso');
  body.children[0].close('confirm');assert.equal(await result,undefined);
});
