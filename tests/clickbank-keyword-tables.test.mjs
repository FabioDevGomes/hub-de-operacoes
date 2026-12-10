import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {mountGuruKeywordTables} from '../src/curadoria/clickbank-top-offers/clickbank-keyword-tables.mjs';

test('botões das tabelas abrem o modal já no tipo de candidata correspondente', async()=>{
 class Element{
  constructor(){this.nodes=new Map();this.handlers={};this.attributes={};this.dataset={};this.classList={add(){},remove(){},contains(){return false}};this.value='';this.textContent='';this.innerHTML='';this.hidden=false;this.kindButtons=['positive','negative'].map(kind=>({dataset:{kind},setAttribute:(name,value)=>{this.attributes[name]=value}}))}
  querySelector(selector){if(!this.nodes.has(selector))this.nodes.set(selector,new Element());return this.nodes.get(selector)}
  querySelectorAll(selector){return selector==='[data-kind]'?this.kindButtons:[]}
  setAttribute(name,value){this.attributes[name]=value}
  getAttribute(name){return this.attributes[name]}
  addEventListener(name,handler){this.handlers[name]=handler}
  contains(){return false}
  before(element){this.inserted=element}
  append(element){this.last=element}
  remove(){}
  showModal(){this.open=true}
  close(){this.open=false}
  focus(){}
 }
 const oldPositive=new Element(),oldNegative=new Element(),body=new Element();
 const root={querySelector:selector=>selector==='.trends-keyword-summary'?oldPositive:selector==='.image-candidate-global'?oldNegative:null};
 globalThis.document={createElement:()=>new Element(),body};
 const view=mountGuruKeywordTables({root,getContext:()=>({offer:{offerId:'42'},trend:{keywordCandidates:[]},negative:[]}),onAdd:async()=>({ok:true})});
 const panel=oldPositive.inserted,dialog=body.last;
 assert.match(panel.innerHTML,/data-open-kind="positive"/);
 assert.match(panel.innerHTML,/data-open-kind="negative"/);
 assert.doesNotMatch(panel.innerHTML,/data-open>/);
 async function openAs(kind){
  const button={dataset:{openKind:kind},hasAttribute:name=>name==='data-open-kind',classList:{contains:()=>false}};
  await panel.handlers.click({target:{closest:selector=>selector==='button'?button:null}});
  assert.equal(dialog.open,true);
  assert.equal(dialog.querySelector('[data-hint]').textContent,kind==='positive'?'Use colchetes para correspondência exata ou aspas para frase.':'As negativas são candidatas para revisão antes da campanha.');
  dialog.close();
 }
 await openAs('positive');
 await openAs('negative');
 view.dispose();
 delete globalThis.document;
});
