import test from 'node:test';
import assert from 'node:assert/strict';
import {selectionState,setSelection} from '../src/curadoria/top-performance/paises-imagens-domain.mjs';
test('Google Imagens limita seleção a três países e conserva avaliações existentes',()=>{
  const eligible=['US','DE','FR','CA'];
  const assessments=[{country:'US',status:'mixed'},{country:'DE',status:'dominant'},{country:'FR',status:'scarce'},{country:'CA',status:'mixed'}];
  const before=JSON.stringify(assessments);
  const state=selectionState({eligible,selected:['US','DE','FR'],assessments});
  assert.equal(state.complete,true);assert.equal(state.done,3);
  assert.equal(setSelection({eligible,selected:state.selected,code:'CA',checked:true}).ok,false);
  const changed=selectionState({eligible,selected:['DE','FR','CA'],assessments});
  assert.equal(changed.complete,true);assert.equal(changed.done,3);assert.equal(JSON.stringify(assessments),before);
});

import {readFileSync} from 'node:fs';
import vm from 'node:vm';
test('mensagem de imagens distingue seleção vazia, seleção obrigatória e conclusão',()=>{
 const html=readFileSync(new URL('../src/curadoria/top-performance/index.html',import.meta.url),'utf8');
 const line=html.split('\n').find(x=>x.includes('const missing=state.selected.filter')&&x.includes("message=$('#topImagesMessage')"));assert.ok(line);
 function render(state,assessments){const message={textContent:'',closest(){return {dataset:{}}}};const context={state,entry:{assessments},Images:{latestByCountry:a=>new Map(a.map(x=>[x.country,x]))},countryName:x=>x,$:()=>message};vm.runInNewContext(line,context);return message.textContent}
 assert.match(render({selected:[],requiresSelection:false},[]),/Selecione ao menos um país/);
 assert.match(render({selected:[],requiresSelection:true},[]),/Selecione até três países/);
 assert.match(render({selected:['US'],requiresSelection:false},[]),/Falta avaliar: US/);
 assert.match(render({selected:['US'],requiresSelection:false},[{country:'US',status:'mixed'}]),/Imagens concluídas/);
});
