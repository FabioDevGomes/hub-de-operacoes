import test from 'node:test';
import assert from 'node:assert/strict';
import {createDetailDecisionControls} from '../src/curadoria/top-performance/detail-decision-controls.mjs';

globalThis.document={createElement:()=>({setAttribute(name,value){this[name]=value}})};
function fixture(){
  let stored={offerId:'25685',currentStatus:'Revisar',notes:'Observação preservada',history:[{status:'Revisar'}]},listRecord=stored;
  const container={children:[],replaceChildren(){this.children=[]},append(button){this.children.push(button)}},status={textContent:''};
  const controls=createDetailDecisionControls({container,status,options:[{value:'Revisar',tone:'review'},{value:'Descartar',tone:'hide'}],getOfferId:()=> '25685',getDecision:()=>listRecord,readDecision:async()=>stored,saveDecision:async value=>{stored=value},appendDecision:(old,value,notes)=>({...old,currentStatus:value,currentStatuses:[value],notes,history:[...old.history,{status:value}]}),flushPending:async()=>true,onSaved:value=>{listRecord=value},formatDate:()=> '29/11, 12:00'});
  return {controls,container,status,getStored:()=>stored,getList:()=>listRecord,updateFromList:value=>{stored=value;listRecord=value}};
}
test('decisão na ficha atualiza o mesmo registro da lista e preserva observações e histórico',async()=>{
  const x=fixture();x.controls.render();assert.equal(x.container.children[0]['aria-pressed'],'true');
  await x.controls.choose('25685','Descartar');
  assert.equal(x.getStored().currentStatus,'Descartar');assert.equal(x.getList().currentStatus,'Descartar');
  assert.equal(x.getStored().notes,'Observação preservada');assert.equal(x.getStored().history.length,2);
  assert.equal(x.container.children[1]['aria-pressed'],'true');
});
test('mudança recebida da lista é refletida ao redesenhar a ficha',async()=>{
  const x=fixture();x.controls.render();x.updateFromList({...x.getStored(),currentStatus:'Descartar'});x.controls.render();
  assert.equal(x.container.children[1]['aria-pressed'],'true');assert.equal(x.getStored().notes,'Observação preservada');
});
