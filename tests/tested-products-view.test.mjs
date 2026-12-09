import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {test} from 'node:test';
import {createRoot,format} from './helpers/view-dom.mjs';
const ctx=vm.createContext({window:{}});
const domainSource=await readFile(new URL('../src/tested-products/domain.js',import.meta.url),'utf8');
const viewSource=await readFile(new URL('../src/tested-products/view.js',import.meta.url),'utf8');
vm.runInContext(domainSource,ctx);vm.runInContext(viewSource,ctx);
const domain=ctx.window.TestedProductsDomain;
const product=(key,active,billed,salesCount=0,profit=billed)=>({key,name:key,label:key,campaigns:[key+' 01'],startDate:'2026-09-01',first:'2026-09-01',last:'2026-09-02',active,totalBilled:billed,totalProfit:profit,salesCount});
test('situação usa estados da Visão Geral e não considera ausência como pausa',()=>{const p={...product('Produto',true,0),campaigns:['Produto 01','Produto 02']},rows=[{c:{nome_campanha_exato:'Produto 01'},status:'pausada'},{c:{nome_campanha_exato:'Produto 02'},status:'ativa'}],evaluate=items=>domain.productOverviewStatuses([p],items,row=>row.status)[0];assert.equal(evaluate(rows).overviewStatus,'ativa');rows[1].status='pausada';assert.equal(evaluate(rows).overviewStatus,'pausada');assert.equal(evaluate(rows.slice(0,1)).overviewStatus,'indisponivel');rows[1].status='ativa';assert.equal(evaluate(rows).overviewStatus,'ativa');assert.equal(p.active,true)});
function harness(products,removed=0){
  const h=createRoot(),saved=new Map(),calls=[],messages=[];
  h.setList('[data-tested-sort]',['product','campaigns','status','revenue','profit','sales','margin'].map(testedSort=>({testedSort})));
  h.setList('[data-tested-col]',['product','revenue','profit','sales','margin'].map(testedCol=>({testedCol})));
  h.setList('[data-tested-column]',[{testedColumn:'revenue'},{testedColumn:'profit'},{testedColumn:'sales'},{testedColumn:'margin'}]);
  h.setList('.catalog-edit',[{key:products[0]?.key||'synthetic',product:products[0]?.label||'Synthetic'}]);
  h.setList('.catalog-remove',[{key:'synthetic',product:'Synthetic'}]);
  const choices={name:null,remove:false},dialogs={prompt:()=>choices.name,confirm:()=>choices.remove};
  const controller=ctx.window.TestedProductsView.mount({root:h.root,getSnapshot:()=>({products,removed}),domain,format,
    preferences:{getItem:key=>saved.get(key)||'[]',setItem:(key,value)=>saved.set(key,value)},
    actions:{saveAdjustments:async(...args)=>calls.push(['adjust',...args]),hide:async(...args)=>calls.push(['hide',...args]),restore:async()=>calls.push(['restore']),purge:()=>calls.push(['purge'])},
    dialogs,toast:(...args)=>messages.push(args)});
  return {...h,controller,saved,calls,dialogs,choices,messages};
}
test('Tested product sorting preserves active first, numeric order, missing last and original array',()=>{
  const rows=[product('Historic',false,null,1),product('Active B',true,20,2),product('Active A',true,100,8)],original=structuredClone(rows);
  assert.equal(domain.sortProducts(rows)[0].label,'Active A');
  assert.equal(domain.sortProducts(rows,'revenue','desc')[0].totalBilled,100);
  assert.equal(domain.sortProducts(rows,'revenue','asc').at(-1).totalBilled,null);
  assert.equal(domain.sortProducts(rows,'profit','desc')[0].totalProfit,100);
  assert.equal(domain.sortProducts(rows,'profit','asc').at(-1).totalProfit,null);
  assert.equal(domain.sortProducts(rows,'sales','desc')[0].salesCount,8);
  assert.deepEqual(rows,original);
  assert.equal(domain.normalizeDate('2027-01-02','2026-10-01'),'2025-01-02');
});
test('Tested view preserves counts, states, currency and escaping',()=>{
  const h=harness([product('<Synthetic>',true,0),product('Historical',false,null,null)],1);h.controller.render();
  assert.equal(h.get('#testedProductsCount').textContent,'2 produtos');
  assert.equal(h.get('#testedActiveProductsCount').textContent,'1 com campanha ativa');
  assert.match(h.get('#testedProductsBody').innerHTML,/data-tested-col="sales" class="num">0<\/td>/);
  assert.match(h.get('#testedProductsBody').innerHTML,/data-tested-col="sales" class="num">—<\/td>/);
  assert.match(h.get('#testedProductsBody').innerHTML,/data-tested-col="profit" class="num">BRL 0\.00<\/td>/);
  assert.match(h.get('#testedProductsBody').innerHTML,/data-tested-col="profit" class="num">—<\/td>/);
  assert.match(h.get('#testedProductsBody').innerHTML,/&lt;Synthetic&gt;/);
  assert.match(h.get('#testedProductsBody').innerHTML,/tested-status active/);
  assert.match(h.get('#testedProductsBody').innerHTML,/BRL 0.00/);
  assert.equal(h.get('#restoreProducts').classList.contains('hidden'),false);
  assert.deepEqual(h.calls,[],'rendering must not invoke catalog writes');
});
test('click alternates the highlighted product without affecting actions',()=>{
  const h=harness([product('Alpha',true,0),product('Beta',true,0)]);
  h.setList('#testedProductsBody tr[data-tested-product]',[{testedProduct:'Alpha'},{testedProduct:'Beta'}]);
  h.controller.render();
  const rows=h.root.querySelectorAll('#testedProductsBody tr[data-tested-product]'),plain={target:{closest:()=>null}},button={target:{closest:()=>({})}};
  rows[0].onclick(plain);assert.equal(rows[0].classList.contains('selected'),true);
  rows[0].onclick(button);assert.equal(rows[0].classList.contains('selected'),true);
  rows[1].onclick(plain);assert.equal(rows[0].classList.contains('selected'),false);assert.equal(rows[1].classList.contains('selected'),true);
  rows[1].onclick(plain);assert.equal(rows[1].classList.contains('selected'),false);assert.deepEqual(h.calls,[]);
});
test('aplica limite, recalcula e informa sucesso; valores inválidos não são salvos',()=>{
  const h=harness([product('Teste',true,0)]);h.controller.render();
  h.get('#testedSimulationLimit').value='8';h.get('#testedSimulationApply').onclick();
  assert.equal(h.saved.get('hub:tested-products:simulation-limit:v1'),'8');
  assert.equal(h.get('#testedSimulationFeedback').textContent,'Simulação atualizada: 8 cliques.');
  h.get('#testedSimulationLimit').value='0';h.get('#testedSimulationApply').onclick();
  assert.equal(h.saved.get('hub:tested-products:simulation-limit:v1'),'8');
  assert.equal(h.get('#testedSimulationFeedback').textContent,'Informe um número entre 1 e 99.');
});
test('atualização de lote espera editor fechar e preserva rascunho, busca e ordenação',async()=>{
  const rows=[product('Alpha',true,100),product('Beta',true,20)],h=harness(rows);h.controller.render();
  h.get('#testedSearch').value='a';h.get('#testedSearch').oninput();
  const sort=h.root.querySelectorAll('[data-tested-sort]').find(item=>item.dataset.testedSort==='revenue');sort.onclick();
  const before=h.get('#testedProductsBody').innerHTML;await h.root.querySelectorAll('.catalog-edit')[0].onclick();
  h.get('#tested-edit-label').value='Rascunho que não pode sumir';rows.push(product('Gamma',true,40));
  h.controller.refreshAfterBatch();h.controller.refreshAfterBatch();
  assert.equal(h.get('#testedEditDialog').open,true);assert.equal(h.get('#tested-edit-label').value,'Rascunho que não pode sumir');
  assert.equal(h.get('#testedProductsBody').innerHTML,before);assert.deepEqual(h.calls,[]);
  h.get('#testedEditCancel').onclick();h.get('#testedEditDialog').onclose();
  const after=h.get('#testedProductsBody').innerHTML;
  assert.equal(h.get('#testedSearch').value,'a');assert.match(after,/>Gamma</);
  assert.ok(after.indexOf('>Beta<')<after.indexOf('>Gamma<'));assert.ok(after.indexOf('>Gamma<')<after.indexOf('>Alpha<'));
  assert.deepEqual(h.calls,[]);
});
test('negative total profit is red without bold and other profit states stay unchanged',()=>{
  const h=harness([product('Loss',true,100,0,-25),product('Profit',true,100,0,25),product('Unknown',false,null,null,null)]);h.controller.render();
  const html=h.get('#testedProductsBody').innerHTML;
  assert.match(html,/data-tested-col="profit" class="num negative">BRL -25\.00<\/td>/);
  assert.match(html,/data-tested-col="profit" class="num">BRL 25\.00<\/td>/);
  assert.match(html,/data-tested-col="profit" class="num">—<\/td>/);
  assert.doesNotMatch(html,/<td data-tested-col="profit"[^>]*><strong>/);
});

test('margin renders between profit and period, with negative, zero and unavailable states',()=>{
  const rows=[product('Loss',true,100,0,-25),product('Gain',true,300,0,100),product('Zero',false,100,0,0),product('No revenue',false,0,0,0),product('Unknown',false,100,0,null)];
  const before=structuredClone(rows),h=harness(rows);h.controller.render();
  const html=h.get('#testedProductsBody').innerHTML;
  assert.match(html,/data-tested-col="margin" class="num negative">-25\.00%<\/td>/);
  assert.match(html,/data-tested-col="margin" class="num">33\.33%<\/td>/);
  assert.match(html,/data-tested-col="margin" class="num">0\.00%<\/td>/);
  assert.equal((html.match(/data-tested-col="margin" class="num">—<\/td>/g)||[]).length,2);
  for(const tr of html.matchAll(/<tr>(.*?)<\/tr>/g)){
    assert.equal((tr[1].match(/<td\b/g)||[]).length,18);
    assert.ok(tr[1].indexOf('data-tested-col="profit"')<tr[1].indexOf('data-tested-col="margin"'));
    assert.ok(tr[1].indexOf('data-tested-col="margin"')<tr[1].indexOf('data-tested-col="period"'));
  }
  assert.match(h.get('#testedColumnsMenu').innerHTML,/Margem \(%\)/);
  h.controller.render();assert.deepEqual(h.calls,[]);assert.deepEqual(rows,before);
});

test('margin supports sorting and persistent visibility without catalog writes',()=>{
  const h=harness([product('Gain',true,100,0,25),product('Loss',true,100,0,-25)]);h.controller.render();
  const sort=h.root.querySelectorAll('[data-tested-sort]').find(el=>el.dataset.testedSort==='margin');
  sort.onclick();assert.ok(h.get('#testedProductsBody').innerHTML.indexOf('>Loss<')<h.get('#testedProductsBody').innerHTML.indexOf('>Gain<'));
  sort.onclick();assert.ok(h.get('#testedProductsBody').innerHTML.indexOf('>Gain<')<h.get('#testedProductsBody').innerHTML.indexOf('>Loss<'));
  const input=h.root.querySelectorAll('[data-tested-column]').find(el=>el.dataset.testedColumn==='margin');
  input.checked=false;input.onchange();h.controller.render();
  assert.equal(h.saved.get('painel-produtos-testados-colunas-v1'),'["margin"]');
  assert.equal(h.root.querySelectorAll('[data-tested-col]').find(el=>el.dataset.testedCol==='margin').classList.contains('hidden-column'),true);
  input.checked=true;input.onchange();
  assert.equal(h.saved.get('painel-produtos-testados-colunas-v1'),'[]');
  assert.deepEqual(h.calls,[]);
});

test('margin reflects manual values and does not add an editor input; empty tables span all columns',()=>{
  const original=product('Synthetic',true,100,0,25),row=domain.applyManualAdjustments(original,{totalBilled:200,totalProfit:40});
  const h=harness([row]);h.controller.render();
  assert.match(h.get('#testedProductsBody').innerHTML,/<td data-manual="true" title="Ajuste manual somente em Produtos Testados" data-tested-col="margin" class="num">20\.00%<\/td>/);
  assert.equal(domain.EDIT_FIELDS.some(field=>field.key==='margin'),false);
  h.get('#testedSearch').value='missing';h.get('#testedSearch').oninput();
  assert.match(h.get('#testedProductsBody').innerHTML,/colspan="18"/);
  const empty=harness([]);empty.controller.render();
  assert.match(empty.get('#testedProductsBody').innerHTML,/colspan="18"/);
  assert.deepEqual(h.calls,[]);
});
test('Tested product search filters product and related campaign names without changing totals or source data',()=>{
  const rows=[product('Café Azul',true,100),product('Produto Beta',true,50),product('Histórico',false,20)];
  rows[0].campaigns=['ResQVac 01 (GM-BB-US)'];rows[0].relatedCampaigns=['ResQVac 01 (GM-BB-US)'];
  const original=structuredClone(rows),h=harness(rows);h.controller.render();
  h.get('#testedSearch').value='cafe';h.get('#testedSearch').oninput();
  assert.match(h.get('#testedProductsBody').innerHTML,/Café Azul/);
  assert.doesNotMatch(h.get('#testedProductsBody').innerHTML,/Produto Beta|Histórico/);
  assert.equal(h.get('#testedProductsCount').textContent,'3 produtos');
  assert.equal(h.get('#testedActiveProductsCount').textContent,'2 com campanhas ativas');
  h.get('#testedSearch').value='resqvac';h.get('#testedSearch').oninput();
  assert.match(h.get('#testedProductsBody').innerHTML,/Café Azul/,'busca por campanha relacionada deve encontrar seu produto');
  assert.doesNotMatch(h.get('#testedProductsBody').innerHTML,/Produto Beta/);
  h.get('#testedSearch').value='sem correspondência';h.get('#testedSearch').oninput();
  assert.match(h.get('#testedProductsBody').innerHTML,/Nenhum produto corresponde à busca/);
  h.get('#testedSearch').value='';h.get('#testedSearch').oninput();
  assert.match(h.get('#testedProductsBody').innerHTML,/Produto Beta/);
  assert.deepEqual(rows,original);assert.deepEqual(h.calls,[],'buscar não grava ajustes, catálogo ou base');
});
test('Tested view preserves sorting and column preferences across rendering',()=>{
  const h=harness([product('Z',true,50),product('A',true,100)]);h.controller.render();
  h.root.querySelectorAll('[data-tested-sort]').find(e=>e.dataset.testedSort==='revenue').onclick();
  assert.ok(h.get('#testedProductsBody').innerHTML.indexOf('>Z<')<h.get('#testedProductsBody').innerHTML.indexOf('>A<'));
  h.root.querySelectorAll('[data-tested-sort]').find(e=>e.dataset.testedSort==='profit').onclick();
  assert.ok(h.get('#testedProductsBody').innerHTML.indexOf('>Z<')<h.get('#testedProductsBody').innerHTML.indexOf('>A<'));
  h.root.querySelectorAll('[data-tested-sort]').find(e=>e.dataset.testedSort==='profit').onclick();
  assert.ok(h.get('#testedProductsBody').innerHTML.indexOf('>A<')<h.get('#testedProductsBody').innerHTML.indexOf('>Z<'));
  const input=h.root.querySelectorAll('[data-tested-column]')[0];input.checked=false;input.onchange();
  assert.equal(h.saved.get('painel-produtos-testados-colunas-v1'),'["revenue"]');
  h.controller.render();
  assert.equal(h.root.querySelectorAll('[data-tested-col]')[1].classList.contains('hidden-column'),true);
  assert.match(h.get('#testedColumnsMenu').innerHTML,/Vendas/);
  assert.match(h.get('#testedColumnsMenu').innerHTML,/Lucro total/);
});
test('Tested catalog editor opens all fields without manual checks, cancels without writes and saves only changed fields',async()=>{
  const h=harness([product('Synthetic',true,50)],1);h.controller.render();
  const edit=h.root.querySelectorAll('.catalog-edit')[0],remove=h.root.querySelectorAll('.catalog-remove')[0];
  await edit.onclick();await remove.onclick();assert.deepEqual(h.calls,[]);
  assert.equal(h.get('#testedEditDialog').open,true);
  assert.equal(h.get('#tested-edit-label').value,'Synthetic');
  assert.equal(h.get('#tested-edit-label').disabled,false);
  assert.doesNotMatch(h.get('#testedEditFields').innerHTML,/type="checkbox"|tested-manual-|Ajuste manual/);
  h.get('#testedEditCancel').onclick();assert.equal(h.get('#testedEditDialog').open,false);assert.deepEqual(h.calls,[]);
  await edit.onclick();h.get('#tested-edit-label').value='Edited';
  await h.get('#testedEditForm').onsubmit({preventDefault(){}});
  h.choices.remove=true;await remove.onclick();
  assert.deepEqual(JSON.parse(JSON.stringify(h.calls)),[['adjust','Synthetic',{label:'Edited'}],['hide','synthetic']]);
  assert.equal(h.get('#testedEditDialog').open,false);
  await h.get('#restoreProducts').onclick();assert.deepEqual(h.calls.at(-1),['restore']);
  assert.doesNotMatch(domainSource,/document|indexedDB|localStorage|fetch\(/);
  assert.doesNotMatch(viewSource,/indexedDB|localStorage|fetch\(/);
  assert.doesNotMatch(viewSource,/\bprompt\(/);
});

test('editor restores individual or all calculated fields without persisting before save',async()=>{
  const base=product('Synthetic',true,50,2,25),row=domain.applyManualAdjustments(base,{label:'Manual',salesCount:10,totalProfit:-100});
  const h=harness([row]);h.controller.render();await h.root.querySelectorAll('.catalog-edit')[0].onclick();
  assert.equal(h.get('#tested-edit-label').disabled,false);assert.equal(h.get('#tested-edit-salesCount').value,'10');
  h.get('#tested-restore-salesCount').onclick();assert.equal(h.get('#tested-edit-salesCount').value,'2');
  assert.deepEqual(h.calls,[]);
  await h.get('#testedEditForm').onsubmit({preventDefault(){}});
  assert.deepEqual(JSON.parse(JSON.stringify(h.calls[0])),['adjust','Synthetic',{label:'Manual',totalProfit:-100}]);
  await h.root.querySelectorAll('.catalog-edit')[0].onclick();h.get('#testedEditReset').onclick();assert.equal(h.get('#tested-edit-label').value,'Synthetic');
  await h.get('#testedEditForm').onsubmit({preventDefault(){}});assert.deepEqual(JSON.parse(JSON.stringify(h.calls.at(-1))),['adjust','Synthetic',{}]);
});

test('saving without editing creates no automatic overrides and restoring still leaves fields editable',async()=>{
  const h=harness([product('Synthetic',true,50)]);h.controller.render();await h.root.querySelectorAll('.catalog-edit')[0].onclick();
  await h.get('#testedEditForm').onsubmit({preventDefault(){}});assert.deepEqual(JSON.parse(JSON.stringify(h.calls[0])),['adjust','Synthetic',{}]);
  await h.root.querySelectorAll('.catalog-edit')[0].onclick();h.get('#testedEditReset').onclick();
  assert.equal(h.get('#tested-edit-salesCount').disabled,false);h.get('#tested-edit-salesCount').value='3';
  await h.get('#testedEditForm').onsubmit({preventDefault(){}});assert.deepEqual(JSON.parse(JSON.stringify(h.calls.at(-1))),['adjust','Synthetic',{salesCount:3}]);
});

test('invalid data keeps editor open and displays field error without a write',async()=>{
  const h=harness([product('Synthetic',true,50)]);h.controller.render();await h.root.querySelectorAll('.catalog-edit')[0].onclick();
  h.get('#tested-edit-campaignCount').value='1.5';
  await h.get('#testedEditForm').onsubmit({preventDefault(){}});
  assert.equal(h.get('#testedEditDialog').open,true);assert.equal(h.get('#tested-edit-campaignCount').getAttribute('aria-invalid'),'true');assert.match(h.get('#tested-error-campaignCount').textContent,/inteira/);assert.deepEqual(h.calls,[]);
});

test('failed persistence leaves draft intact; duplicate submissions and closing while saving are blocked',async()=>{
  const h=harness([product('Synthetic',true,50)]);h.controller.render();await h.root.querySelectorAll('.catalog-edit')[0].onclick();
  h.get('#tested-edit-salesCount').value='7';
  // A deferred action proves the view waits for the catalog transaction, not a base reload.
  let rejectSave;const result=new Promise((_,reject)=>{rejectSave=reject});
  const second=createRoot();let calls=0;const controller=ctx.window.TestedProductsView.mount({root:second.root,getSnapshot:()=>({products:[product('Synthetic',true,50)],removed:0}),domain,format,preferences:{getItem:()=>null,setItem(){}},dialogs:{confirm:()=>false},toast(){},actions:{saveAdjustments:()=>{calls++;return result}}});
  second.setList('.catalog-edit',[{key:'Synthetic'}]);controller.render();await second.root.querySelectorAll('.catalog-edit')[0].onclick();
  second.get('#tested-edit-salesCount').value='7';
  const saving=second.get('#testedEditForm').onsubmit({preventDefault(){}});await second.get('#testedEditForm').onsubmit({preventDefault(){}});
  const beforeRefresh=second.get('#testedProductsBody').innerHTML;controller.refreshAfterBatch();assert.equal(second.get('#testedProductsBody').innerHTML,beforeRefresh);
  second.get('#testedEditCancel').onclick();let cancelled=false;second.get('#testedEditDialog').oncancel({preventDefault(){cancelled=true}});
  assert.equal(calls,1);assert.equal(cancelled,true);assert.equal(second.get('#testedEditDialog').open,true);assert.equal(second.get('#testedEditSave').disabled,true);
  rejectSave(new Error('Synthetic catalog failure'));await saving;
  assert.match(second.get('#testedEditError').textContent,/catalog failure/);assert.equal(second.get('#tested-edit-salesCount').value,'7');assert.equal(second.get('#testedEditSave').disabled,false);assert.equal(second.get('#testedEditDialog').open,true);
  second.get('#testedEditCancel').onclick();second.get('#testedEditDialog').onclose();assert.equal(second.get('#testedEditDialog').open,false);
});

test('manual values keep their tooltip without a secondary product label or pencil icons, preserving missing versus zero',()=>{
  const row=domain.applyManualAdjustments(product('Synthetic',true,50,2),{salesCount:0,campaignCount:null,totalProfit:-5,relatedCampaigns:['<manual>']});
  const h=harness([row]);h.controller.render();const html=h.get('#testedProductsBody').innerHTML;
  assert.doesNotMatch(html,/Ajuste manual nesta lista|tested-adjustment-badge/);assert.match(html,/data-manual="true"/);assert.match(html,/data-tested-col="product" class="name">Synthetic<\/td>/);assert.match(html,/data-tested-col="campaigns" class="num">—/);assert.match(html,/data-tested-col="sales" class="num">0/);assert.match(html,/&lt;manual&gt;/);assert.equal(domain.editorValues(row).campaignCount,null);
  assert.match(html,/title="Ajuste manual somente em Produtos Testados"/);assert.doesNotMatch(html,/tested-manual-marker|✎|✏/);
});
