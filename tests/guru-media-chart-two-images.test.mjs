import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCurationBridge} from '../src/curadoria/curadoria-central-lab.mjs';
import {configureGuruCentral} from '../src/curadoria/top-performance/top-performance-storage.mjs?v=10';
import {mountOfferChartView} from '../src/curadoria/top-performance/guru-media-chart-view.mjs';

class Element {
  constructor(tag='div'){this.tag=tag;this.children=[];this.style={};this.listeners={};this.attributes={};this.hidden=false;this.disabled=false;this.textContent='';this.open=false}
  append(...nodes){for(const node of nodes){if(node.parentElement)node.remove();node.parentElement=this;this.children.push(node)}}
  before(node){const i=this.parentElement.children.indexOf(this);node.parentElement=this.parentElement;this.parentElement.children.splice(i,0,node)}
  remove(){if(this.parentElement){const a=this.parentElement.children;a.splice(a.indexOf(this),1);this.parentElement=null}}
  insertAdjacentElement(_where,node){this.parentElement.append(node)}
  setAttribute(k,v){this.attributes[k]=v}
  removeAttribute(k){delete this[k]}
  addEventListener(k,fn){this.listeners[k]=fn}
  setPointerCapture(){}
  getBoundingClientRect(){const width=/min\((\d+)px/.exec(this.style.width||'');return {width:width?Number(width[1]):300,height:Number.parseInt(this.style.height)||210}}
  showModal(){this.open=true}
  close(){this.open=false;this.listeners.close?.()}
  get firstElementChild(){return this.children[0]}
}

test('cada imagem mostra a data própria acima do print e omite data desconhecida',()=>{
  const originalDocument=globalThis.document,originalStorage=globalThis.localStorage;
  const body=new Element('body');globalThis.document={createElement:tag=>new Element(tag),body};globalThis.localStorage={getItem:()=>null,setItem:()=>{}};
  try{
    const parent=new Element(),target=new Element();parent.append(target);
    const offer={offerId:'1',trendsChartImage:new Blob(['one']),trendsChartImageCapturedAt:'2026-12-03T14:54:00.000Z',trendsChartImage2:new Blob(['two'])};
    const view=mountOfferChartView({target,getOffer:()=>offer,getOffers:()=>[offer],getTrend:()=>({}),onSaved:()=>{},persist:()=>{}});view.load(offer);
    const visit=node=>[node,...node.children.flatMap(visit)],nodes=visit(parent),times=nodes.filter(node=>node.tag==='time');
    assert.deepEqual(nodes.filter(node=>node.tag==='button').map(node=>node.textContent),['Colar imagem 1','Ampliar imagem 1','Colar imagem 2','Ampliar imagem 2']);
    assert.equal(times.length,2);assert.equal(times[0].textContent,new Intl.DateTimeFormat('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}).format(new Date(offer.trendsChartImageCapturedAt)));assert.equal(times[1].textContent,'');
    for(const node of times)assert.equal(node.parentElement.children[0],node);
  }finally{globalThis.document=originalDocument;globalThis.localStorage=originalStorage}
});

