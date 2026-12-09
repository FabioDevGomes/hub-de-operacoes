import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const context=vm.createContext({window:{}});
vm.runInContext(await readFile(new URL('../src/overview/deferred-capture-notice.js',import.meta.url),'utf8'),context);
function element(){return{children:[],style:{},hidden:false,handlers:{},setAttribute(){},append(...items){this.children.push(...items)},addEventListener(type,fn){this.handlers[type]=fn}}}
test('notice remains visible until closed and its refresh button invokes reload',()=>{
  let reloads=0;const document={body:element(),createElement:element},notice=context.window.HubDeferredCaptureNotice.create({document,reload:()=>reloads++});
  notice.show();notice.show();assert.equal(document.body.children.length,1);
  const panel=document.body.children[0],buttons=panel.children[2].children;assert.equal(panel.hidden,false);
  buttons[0].handlers.click();assert.equal(panel.hidden,true);notice.show();assert.equal(panel.hidden,false);
  buttons[1].handlers.click();assert.equal(reloads,1);
});
