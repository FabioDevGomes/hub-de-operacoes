import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {mountHotMsTrendsSave, sameTrendAssessment} from '../src/curadoria/hot-offers-ms/hot-offers-ms-trends-save.mjs';

function harness(persist = async()=>true) {
  const handlers = new Map(), calls = [], messages = [];
  const button = {disabled:true,addEventListener:(event,handler)=>handlers.set(event,handler)};
  let context = {tab:'trends',offerKey:'hot:synthetic',previous:null,
    draft:{status:'stable',term:'Synthetic Collar',countries:['US','CA'],productAge:'new'}};
  const action = mountHotMsTrendsSave({button,getContext:()=>context,
    persist:async(...args)=>{calls.push(args);return persist(...args);},
    feedback:message=>messages.push(message)});
  return {button,calls,messages,action,click:()=>handlers.get('click')(),
    get context(){return context;},set context(value){context=value;}};
}




test('Salvar vazio de países e momento preserva os campos opcionais',async()=>{
  const h=harness();h.context.draft.countries=[];h.context.draft.productAge='';
  await h.click();assert.deepEqual(h.calls[0][2],{
    term:'Synthetic Collar',countries:[],productAge:'',
  });
});




test('resposta tardia não confirma em outra oferta nem reabilita o Salvar do iframe',async()=>{
  let complete;const h=harness(()=>new Promise(resolve=>{complete=resolve;}));
  const pending=h.click();h.context={...h.context,tab:'glimpse',offerKey:'hot:other'};
  h.button.disabled=true;complete(true);await pending;
  assert.equal(h.button.disabled,true);
  assert.equal(h.messages.at(-1),'Salvando…');
});

test('integração publicada preserva seleção pendente, Salvar manual, banco próprio e ficha aberta',async()=>{
  const view=await readFile(new URL('../src/curadoria/hot-offers-ms/hot-offers-ms-view.mjs',import.meta.url),'utf8');
  const page=await readFile(new URL('../src/curadoria/hot-offers-ms/hot-offers-ms-page.mjs',import.meta.url),'utf8');
  const published=await readFile(new URL('../dist/curadoria/hot-offers-ms/hot-offers-ms-trends-save.mjs',import.meta.url),'utf8');
  const source=await readFile(new URL('../src/curadoria/hot-offers-ms/hot-offers-ms-trends-save.mjs',import.meta.url),'utf8');
  assert.equal(published,source);
  assert.match(view,/status:\$\('#trendResults \[data-trends-result\]\.selected'\)/);
  assert.match(view,/TrendsUI\.renderResultButtons[\s\S]*?value=>trendsSave\.select/);
  assert.match(view,/persist:\(\.\.\.args\)=>actions\.saveTrend\(\.\.\.args\)/);
  assert.match(page,/await Storage\.put\(Storage\.STORES\.trends,stored\);[\s\S]*?view\.refreshOffer\(item,'trends'\)/);
  assert.match(page,/view\.showToast\('Avaliação de Trends salva\.'\);\s+return true;/);
});
