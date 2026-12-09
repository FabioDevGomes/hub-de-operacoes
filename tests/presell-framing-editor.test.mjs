import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mountFramingEditor} from '../src/copy-ficha/presell-frame-editor.mjs';

test('botão confirma apenas a imagem e os controles atuais',()=>{
  const nodes=new Map(), handlers={};
  const node=()=>({style:{setProperty(name,value){this[name]=value}},dataset:{},className:'',classList:{toggle(){}},addEventListener(type,fn){this[type]=fn},querySelector(selector){return find(selector)},replaceChildren(...children){this.children=children}});
  const find=selector=>{if(!nodes.has(selector))nodes.set(selector,node());return nodes.get(selector)};
  const brands=[node(),node()];const root=node();root.innerHTML='';root.insertBefore=()=>{};root.querySelectorAll=selector=>selector==='[data-pfe-brand]'?brands:[];root.addEventListener=(type,fn)=>{handlers[type]=fn};
  let button;const documentBefore=globalThis.document;
  globalThis.document={createElement(tag){if(tag==='section')return root;if(tag==='button'){button=node();return button}return node()}};
  const map=new Map(),storage={getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v)};
  try {
    let currentDelivery='delivery-1';
    const editor=mountFramingEditor({host:{append(){}},getContext:()=>({deliveryId:currentDelivery,product:'Produto'}),getStorage:()=>storage});
    assert.match(root.innerHTML,/max="300" value="100" data-pfe-range=/);
    assert.match(root.innerHTML,/min="-100" max="100" value="50" data-pfe-range="desktopX"/);
    assert.match(root.innerHTML,/min="-100" max="100" value="50" data-pfe-range="mobileX"/);
    nodes.set('[data-pfe-save]',button);
    editor.refresh();editor.setCaptures({desktop:{data:'AA'},mobile:{data:'AA'}},'delivery-1');editor.setImage('data:image/png;base64,AA','delivery-1','a'.repeat(64));
    handlers.input({target:{dataset:{pfeRange:'desktopZoom'},value:'300'}});handlers.input({target:{dataset:{pfeRange:'mobileZoom'},value:'300'}});
    assert.equal(editor.getValue().desktopZoom,300);assert.equal(editor.getValue().mobileZoom,300);
    handlers.input({target:{dataset:{pfeRange:'desktopX'},value:'-100'}});handlers.input({target:{dataset:{pfeRange:'mobileX'},value:'-100'}});
    assert.equal(editor.getValue().desktopX,-100);assert.equal(editor.getValue().mobileX,-100);
    editor.setLogo('data:image/png;base64,BB','delivery-1');assert.equal(brands[0].children[0].src,'data:image/png;base64,BB');assert.equal(brands[1].children[0].src,'data:image/png;base64,BB');
    handlers.input({target:{dataset:{pfeLogoSize:'desktop'},value:'150'}});
    assert.equal(brands[0].children[0].style.maxWidth,'min(100%, 12cqw)');
    assert.equal(brands[1].children[0].style.maxWidth,'min(100%, 110px)');
    handlers.input({target:{dataset:{pfeLogoSize:'mobile'},value:'75'}});
    assert.equal(brands[0].children[0].style.maxWidth,'min(100%, 12cqw)');
    assert.equal(brands[1].children[0].style.maxWidth,'min(100%, 82.5px)');
    assert.match(editor.getInstruction(),/computador 150%; celular 75%/);
    assert.deepEqual(JSON.parse(storage.getItem('hub:presell-logo-size:v1:delivery-1')),{desktop:150,mobile:75});
    editor.setLogo('data:image/png;base64,CC','outra-entrega');assert.equal(brands[0].children[0].src,'data:image/png;base64,BB');
    assert.equal(button.textContent,'Salvar enquadramento');button.click();assert.equal(button.textContent,'Enquadramento salvo');assert.ok(editor.getApproved());
    assert.equal(find('.pfe-visual').style['--hub-image'],'url("data:image/png;base64,AA")');
    editor.setDeviceImage('mobile','data:image/png;base64,CC','delivery-1','c'.repeat(64));
    assert.equal(find('[data-pfe-image-origin="desktop"]' ).textContent,'Imagem original');assert.equal(find('[data-pfe-image-origin="mobile"]' ).textContent,'Imagem normalizada');
    assert.equal(button.textContent,'Salvar enquadramento');assert.equal(editor.getApproved(),null);
    button.click();assert.deepEqual(editor.getApproved().imageIdentities,{desktop:'a'.repeat(64),mobile:'c'.repeat(64)});
    editor.setImage('data:image/png;base64,AA','delivery-1','a'.repeat(64),true);
    editor.setDeviceImage('mobile','data:image/png;base64,CC','delivery-1','c'.repeat(64),true);
    editor.reconcileImageApproval();assert.ok(editor.getApproved());
    handlers.input({target:{dataset:{pfeRange:'desktopX'},value:'51'}});assert.equal(button.textContent,'Salvar enquadramento');assert.equal(editor.getApproved(),null);
    handlers.input({target:{dataset:{pfeRange:'desktopX'},value:'50'}});assert.equal(button.textContent,'Salvar enquadramento');
    button.click();assert.ok(editor.getApproved());editor.setImage('data:image/png;base64,BB','delivery-1','b'.repeat(64));assert.equal(button.textContent,'Salvar enquadramento');assert.equal(editor.getApproved(),null);
    currentDelivery='delivery-2';editor.refresh();editor.setLogo('data:image/png;base64,CC','delivery-2');
    assert.equal(brands[0].children[0].style.maxWidth,'min(100%, 8cqw)');
    currentDelivery='delivery-1';editor.refresh();editor.setLogo('data:image/png;base64,BB','delivery-1');
    assert.equal(brands[0].children[0].style.maxWidth,'min(100%, 12cqw)');
    assert.equal(brands[1].children[0].style.maxWidth,'min(100%, 82.5px)');
  } finally {globalThis.document=documentBefore}
});

test('aplicar sugestão atualiza e salva o enquadramento da mesma imagem',()=>{
 const nodes=new Map(),handlers={};
 const node=()=>({style:{setProperty(name,value){this[name]=value}},dataset:{},className:'',classList:{toggle(){}},addEventListener(type,fn){this[type]=fn},querySelector(selector){return find(selector)},replaceChildren(){}});
 const find=selector=>{if(!nodes.has(selector))nodes.set(selector,node());return nodes.get(selector)};
 const root=node();root.insertBefore=()=>{};root.querySelectorAll=()=>[];root.addEventListener=(type,fn)=>{handlers[type]=fn};
 const visual=find('.pfe-visual');visual.clientWidth=390;visual.clientHeight=214.875;
 let button;const oldDocument=globalThis.document,oldImage=globalThis.Image;
 globalThis.document={createElement(tag){if(tag==='section')return root;if(tag==='button'){button=node();return button}return node()}};
 globalThis.Image=class{constructor(){this.naturalWidth=931;this.naturalHeight=522}set src(value){this._src=value;queueMicrotask(()=>this.onload?.())}get src(){return this._src}};
 const map=new Map(),storage={getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v)};
 try{
  const editor=mountFramingEditor({host:{append(){}},getContext:()=>({deliveryId:'delivery-test',product:'Produto'}),getStorage:()=>storage});nodes.set('[data-pfe-save]',button);
  editor.refresh();editor.setCaptures({desktop:{data:'AA'},mobile:{data:'AA'}},'delivery-test');editor.setImage('data:image/png;base64,AA','delivery-test','a'.repeat(64));
  handlers.input({target:{dataset:{pfeRange:'mobileY'},value:'52'}});handlers.input({target:{dataset:{pfeRange:'mobileZoom'},value:'103'}});
  return new Promise(resolve=>queueMicrotask(resolve)).then(()=>{
   assert.match(find('[data-pfe-coverage="mobile"]').textContent,/faixa/);
   assert.equal(find('[data-pfe-coverage-apply="mobile"]').textContent,'Aplicar e salvar zoom de 105%');
   handlers.click({target:{dataset:{pfeCoverageApply:'mobile'}}});
   assert.equal(editor.getValue().mobileZoom,105);assert.equal(editor.getApproved().values.mobileZoom,105);
   const saved=JSON.parse(storage.getItem('hub:presell-framing-approved:v1:delivery-test'));assert.equal(saved.framing.mobileZoom,105);assert.equal(saved.imageIdentity,'a'.repeat(64));
  }).finally(()=>{globalThis.document=oldDocument;globalThis.Image=oldImage});
 }catch(error){globalThis.document=oldDocument;globalThis.Image=oldImage;throw error}
});
