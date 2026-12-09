import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import fs from 'node:fs';
const source=fs.readFileSync(new URL('../public/track.js',import.meta.url),'utf8');
async function visit(search,store=new Map(),opts={}){
 let seq=1,listener,page;const beacons=[],location=new URL('https://presell.example/page'+search);const ls={getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
 const w={location,sessionStorage:ls,history:{state:null,replaceState(_s,_t,url){Object.assign(location,new URL(url))}},crypto:{randomUUID:()=>`00000000-0000-4000-8000-${String(seq++).padStart(12,'0')}`},dispatchEvent(){}};
 const doc={currentScript:{dataset:{endpoint:'https://track.example/collect.php',...opts},src:'https://track.example/track.js'},baseURI:location.href,referrer:'',addEventListener(_n,fn){listener=fn}};
 const fetch=(_u,opts)=>{page=JSON.parse(opts.body);return Promise.resolve({ok:true,json:async()=>({ok:true,recorded:true})})};
 vm.runInNewContext(source,{window:w,document:doc,navigator:{sendBeacon(_u,b){beacons.push(b);return true}},fetch,URL,URLSearchParams,Blob,CustomEvent:class {}});
 const link={href:'https://www.fasttrack20.com/offer?sub1=original',hasAttribute:()=>false};listener({target:{closest:()=>link}});return {page,click:JSON.parse(await beacons[0].text()),link,store};
}
test('teste persiste no recarregamento e marca visita e saída preservando o afiliado',async()=>{const a=await visit('?hub_test=1'),b=await visit('',a.store);for(const x of [a,b]){assert.equal(x.page.is_test,1);assert.equal(x.click.is_test,1);assert.equal(new URL(x.link.href).searchParams.get('sub1'),'original');assert.equal(new URL(x.link.href).searchParams.get('sub6'),x.click.click_id)}});
test('acesso real, nova atribuição e encerramento explícito',async()=>{const a=await visit('');assert.equal(a.page.is_test,0);const b=await visit('?hub_test=1');const c=await visit('?gclid=real',b.store);assert.equal(c.page.is_test,0);const d=await visit('?hub_test=1');assert.equal((await visit('?hub_test=0',d.store)).click.is_test,0)});
test('a página própria de teste inicia modo de teste',async()=>{assert.equal((await visit('',new Map(),{hubTest:'1'})).page.is_test,1)});
test('um recarregamento com a mesma atribuição permanece teste',async()=>{const a=await visit('?hub_test=1&utm_campaign=teste');assert.equal((await visit('?utm_campaign=teste',a.store)).page.is_test,1);assert.equal((await visit('?utm_campaign=outra',a.store)).page.is_test,0)});
