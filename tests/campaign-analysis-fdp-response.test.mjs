import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mountResponse} from '../src/product-diary/fdp-response.mjs';

test('recebe Response vinculada, preserva resumo manual e recupera após recarga',async()=>{
 const current={campaignId:'campaign-1',accountId:'1234567890',campaignName:'Nome completo'},id='a'.repeat(32),nodes=new Map();
 const root={querySelector(s){if(!nodes.has(s))nodes.set(s,{textContent:'',hidden:false,disabled:false,addEventListener(_,fn){this.click=fn}});return nodes.get(s)}};
 const map=new Map(),storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)},ident=JSON.stringify([current.campaignId,current.accountId,current.campaignName]);
 storage.setItem('hub:fdp:campaign-request:v1:'+encodeURIComponent(ident),JSON.stringify({id}));storage.setItem('manual-original','preservado');
 const periodo={start:'2026-11-01',end:'2026-11-27'},response={protocolo:'FDP',versao:1,id_request:id,numero:1,situacao:'concluida',campanha:current,periodo,ponto_de_atencao:'Atenção',conclusao:'Conclusão',base:'Base',relatorio:'Relatório completo'};
 const original=globalThis.fetch;globalThis.fetch=async()=>({ok:true,json:async()=>({request:{dados:{...current,...periodo}},response})});
 try{const controller=mountResponse({root,storage,getCurrent:()=>current,getManual:()=>null});await root.querySelector('[data-fdp-response]').click();assert.equal(root.querySelector('[data-analysis-attention]').textContent,'Atenção');assert.match(root.querySelector('[data-analysis-date]').textContent,/01\/11\/2026 a 27\/11\/2026/);assert.equal(root.querySelector('[data-fdp-report-text]').textContent,'Relatório completo');assert.equal(storage.getItem('manual-original'),'preservado');root.querySelector('[data-analysis-attention]').textContent='';controller.render(current,null);assert.equal(root.querySelector('[data-analysis-attention]').textContent,'Atenção');controller.render(current,{at:'2099-01-01T00:00:00Z'});assert.equal(root.querySelector('[data-fdp-report]').hidden,true);assert.equal(map.size,4)}finally{globalThis.fetch=original}
});

test('rejeita Response de campanha diferente antes de gravar',async()=>{
 const c={campaignId:'c',accountId:'1234567890',campaignName:'A'},id='b'.repeat(32),nodes=new Map(),map=new Map();const root={querySelector(s){if(!nodes.has(s))nodes.set(s,{textContent:'',addEventListener(_,fn){this.click=fn}});return nodes.get(s)}};const storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)};storage.setItem('hub:fdp:campaign-request:v1:'+encodeURIComponent(JSON.stringify([c.campaignId,c.accountId,c.campaignName])),JSON.stringify({id}));const original=globalThis.fetch;globalThis.fetch=async()=>({ok:true,json:async()=>({request:{dados:{...c,start:'2026-01-01',end:'2026-01-02'}},response:{campanha:{...c,campaignName:'Outra'},id_request:id,periodo:{start:'2026-01-01',end:'2026-01-02'}}})});try{mountResponse({root,storage,getCurrent:()=>c,getManual:()=>null});await root.querySelector('[data-fdp-response]').click();assert.match(root.querySelector('[data-fdp-response-status]').textContent,/não corresponde/);assert.equal(map.size,1)}finally{globalThis.fetch=original}
});
