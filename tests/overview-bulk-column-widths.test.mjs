import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {createRoot,format} from './helpers/view-dom.mjs';

const context=vm.createContext({window:{},setTimeout,clearTimeout,setInterval,clearInterval,performance});
for(const file of ['../src/overview-domain.js','../src/overview/view.js'])vm.runInContext(await readFile(new URL(file,import.meta.url),'utf8'),context);
const key='hub:overview:bulk-action-column-widths:v1';
function setup(saved){
  const {root,get,setList}=createRoot(),css=new Map(),storage={getItem:k=>saved.get(k)||null,setItem:(k,v)=>saved.set(k,v)};
  setList('.overview-bulk-column-resizer',[{bulkResize:'campaign'}]);
  const handle=root.querySelectorAll('.overview-bulk-column-resizer')[0];
  handle.parentElement={getBoundingClientRect:()=>({width:200})};
  handle.setPointerCapture=()=>{};handle.hasPointerCapture=()=>false;
  get('#overviewBulkColumnsViewport').style={setProperty:(k,v)=>css.set(k,v),removeProperty:k=>css.delete(k)};
  get('#overviewBulkColumnsHeader').style={};get('#overviewCampaignBulkActionList').style={};
  context.window.OverviewView.mount({root,state:{totalsMode:'consolidated'},getSnapshot:()=>({rows:[]}),domain:context.window.OverviewDomain,format,actions:{},preferences:storage});
  return{handle,css,get};
}
const event=(extra={})=>({button:0,pointerId:1,clientX:100,preventDefault(){},stopPropagation(){},...extra});
test('arrastar salva a largura e uma nova abertura restaura a preferência',()=>{
  const saved=new Map(),first=setup(saved);
  assert.equal(saved.size,0);
  first.handle.onpointerdown(event());first.handle.onpointermove(event({clientX:150}));first.handle.onpointerup(event({clientX:150}));
  assert.equal(JSON.parse(saved.get(key)).campaign,250);
  assert.equal(first.css.get('--bulk-campaign'),'250px');
  assert.equal(setup(saved).css.get('--bulk-campaign'),'250px');
});
test('cancelar o arraste preserva a largura anterior; teclado também salva',()=>{
  const saved=new Map([[key,JSON.stringify({campaign:220})]]),view=setup(saved);
  view.handle.onpointerdown(event());view.handle.onpointermove(event({clientX:160}));view.handle.onpointercancel(event());
  assert.equal(view.css.get('--bulk-campaign'),'220px');
  assert.equal(JSON.parse(saved.get(key)).campaign,220);
  view.handle.onkeydown(event({key:'ArrowRight'}));
  assert.equal(JSON.parse(saved.get(key)).campaign,230);
});
