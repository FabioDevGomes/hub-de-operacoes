import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {renderOfferQuestions,readOfferQuestionAnswers,copyOfferQuestions} from '../src/copy-ficha/copy-ficha-questions-view.mjs';
import {buildOfferQuestionAnswers,formatOfferQuestionAnswers} from '../src/copy-ficha/copy-ficha-questions.mjs';

// Minimal DOM in memory: never reads or writes the real browser profile.
function fakeRoot(){
  const doc={createElement:tag=>new Element(tag)};
  class Element{
    constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.style={};this.attributes={};this.ownerDocument=doc;this.scrollHeight=32}
    append(...nodes){this.children.push(...nodes)}
    replaceChildren(...nodes){this.children=nodes}
    setAttribute(key,value){this.attributes[key]=value}
    querySelectorAll(){return this.children.flatMap(node=>[...(node.dataset.offerAnswer?[node]:[]),...node.querySelectorAll()])}
  }
  const host=new Element('div'),button=new Element('button');
  return {host,button,querySelector:selector=>selector==='#copyOfferQuestions'?host:button,querySelectorAll:()=>host.querySelectorAll()};
}

test('questions render editable, accessible and text-safe; clear disables copying',()=>{
  const root=fakeRoot();renderOfferQuestions(root);assert.equal(root.button.disabled,true);
  renderOfferQuestions(root,[{id:'product',question:'Product?',answer:'<img onerror=bad>',pending:true}]);
  const [field]=root.querySelectorAll();assert.equal(field.tagName,'textarea');assert.equal(field.value,'<img onerror=bad>');
  assert.equal(field.attributes['aria-labelledby'],'copyQuestionLabel-product');assert.equal(field.rows,1);assert.equal(field.style.height,'32px');assert.equal(root.button.disabled,false);
  field.value='Manual answer';assert.deepEqual(readOfferQuestionAnswers(root),[{question:'Product?',answer:'Manual answer'}]);
  renderOfferQuestions(root);assert.equal(root.querySelectorAll().length,0);assert.equal(root.button.disabled,true);
});
