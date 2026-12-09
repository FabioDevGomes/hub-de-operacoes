import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {prepareAgentPage} from '../src/copy-ficha/presell-agent-page.mjs';
import {preparePresellTrackingBatch} from '../src/copy-ficha/copy-ficha-tracking-service.mjs';

const tracker=await readFile(new URL('../tracking-mvp/public/track.js',import.meta.url),'utf8');
const url='https://www.fasttrack20.com/path/?sub1=a&sub2=b&sub3=c&sub4=d&sub5=e';
const source=`<html><head></head><body><a href="${url.replaceAll('&','&amp;')}">Oferta</a></body></html>`;

async function simulatePage({hostname,productKey}) {
  const html=prepareAgentPage(source,{hostname,productKey,scriptUrl:'https://track.example/track.js',collectorUrl:'https://track.example/collect.php'});
  const tag=html.match(/<script\s+[^>]+><\/script>/)[0];
  const attr=name=>tag.match(new RegExp(`${name}="([^"]+)"`))[1];
  const captures=[],listeners={},storage=new Map();let next=0;
  const location={hostname,origin:`https://${hostname}`,pathname:'/',search:'?gclid=google-test'};
  const link={href:url,hasAttribute:()=>false};
  const document={currentScript:{src:attr('src'),dataset:{endpoint:attr('data-endpoint'),productKey:attr('data-product-key'),presellHost:attr('data-presell-host')}},baseURI:`${location.origin}/`,referrer:'',addEventListener:(type,fn)=>{listeners[type]=fn}};
  const window={location,crypto:{randomUUID:()=>`00000000-0000-4000-8000-${String(++next).padStart(12,'0')}`},sessionStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)},dispatchEvent:()=>{}};
  const fetch=(_endpoint,options)=>{captures.push(JSON.parse(options.body));return Promise.resolve({json:async()=>({ok:true,recorded:true})})};
  const navigator={sendBeacon:(_endpoint,body)=>{captures.push(body);return true}};
  vm.runInNewContext(tracker,{window,document,navigator,fetch,URL,URLSearchParams,Blob,CustomEvent:class {constructor(type,init){this.type=type;this.detail=init.detail}}});
  listeners.click({target:{closest:()=>link}});
  const outbound=JSON.parse(await captures[1].text());
  return {view:captures[0],outbound,href:link.href,html};
}
test('páginas por conta emitem visita e clique com domínio e chave corretos, preservando sub1 a sub5',async()=>{
  const targets=[{hostname:'produto.example.com',productKey:'produto-conta-7890'},{hostname:'produto.example.net',productKey:'produto-conta-7891'}];
  for(const target of targets){
    const result=await simulatePage(target);
    assert.equal(result.view.event_type,'page_view');assert.equal(result.view.click_id,null);
    assert.equal(result.outbound.event_type,'outbound_click');
    for(const event of [result.view,result.outbound]){assert.equal(event.presell_host,target.hostname);assert.equal(event.product_key,target.productKey);assert.equal(event.gclid,'google-test')}
    const destination=new URL(result.href);for(let i=1;i<=5;i++)assert.equal(destination.searchParams.get(`sub${i}`),'abcde'[i-1]);
    assert.equal(destination.searchParams.get('sub6'),result.outbound.click_id);
    assert.ok(result.html.includes('sub1=a&amp;sub2=b'));
  }
});
test('chaves iguais de contas diferentes são recusadas antes de consultar ou alterar Tracks',async()=>{
  let called=false;
  const targets=['1234567890','9999997890'].map((accountId,i)=>({enabled:true,accountId,hostname:`produto${i}.example.com`,platform:'gurumedia',productName:'Produto'}));
  await assert.rejects(preparePresellTrackingBatch(targets,{readToken:()=>{called=true;return {token:'unused'}}}),/mesma chave de Track/);
  assert.equal(called,false);
});

test('recusa mudança concorrente no domínio antes do cadastro',async()=>{
  const target={enabled:true,accountId:'1234567890',hostname:'produto.example.com',platform:'gurumedia',productName:'Produto'};
  let reads=0,adds=0;
  const plan=await preparePresellTrackingBatch([target],{readToken:()=>({token:'test'}),fetchDomains:async()=>++reads===1?[]:[{hostname:target.hostname,platform:'clickbank',productKey:'outro'}],addDomain:async()=>{adds++}});
  await assert.rejects(plan.commit(),/mudou após a análise/);assert.equal(adds,0);
});
test('recusa reutilização quando Track muda após a análise',async()=>{
  const target={enabled:true,accountId:'1234567890',hostname:'produto.example.com',platform:'gurumedia',productName:'Produto'};
  let reads=0,adds=0;
  const plan=await preparePresellTrackingBatch([target],{readToken:()=>({token:'test'}),fetchDomains:async()=>++reads===1?[{hostname:target.hostname,platform:'gurumedia',productKey:'produto-conta-7890'}]:[],addDomain:async()=>{adds++}});
  await assert.rejects(plan.commit(),/deixou de existir/);assert.equal(adds,0);
});
test('reutiliza Track idêntica criada após análise sem atualizar seu registro',async()=>{
  const target={enabled:true,accountId:'1234567890',hostname:'produto.example.com',platform:'gurumedia',productName:'Produto'};
  let reads=0,adds=0;
  const plan=await preparePresellTrackingBatch([target],{readToken:()=>({token:'test'}),fetchDomains:async()=>++reads===1?[]:[{hostname:target.hostname,platform:'gurumedia',productKey:'produto-conta-7890'}],addDomain:async()=>{adds++}});
  const result=await plan.commit();assert.equal(result[0].outcome,'reused');assert.equal(adds,0);
});

test('plano para duas contas cadastra Tracks distintas e confirma domínio, plataforma e chave',async()=>{
  const domains=[],targets=['1234567890','1234567891'].map((accountId,i)=>({enabled:true,accountId,hostname:`produto${i}.example.com`,platform:'gurumedia',productName:'Produto'}));
  const plan=await preparePresellTrackingBatch(targets,{readToken:()=>({token:'isolated'}),fetchDomains:async()=>[...domains],addDomain:async(_token,hostname,details)=>{domains.push({hostname,productKey:details.productKey,platform:details.platform});return {added:[hostname],updated:[],alreadyAllowed:[],productKey:details.productKey,platform:details.platform}}});
  assert.equal(domains.length,0);const result=await plan.commit();
  assert.deepEqual(result.map(x=>x.productKey),['produto-conta-7890','produto-conta-7891']);
  assert.deepEqual(result.map(x=>x.hostname),['produto0.example.com','produto1.example.com']);
});
test('análise não escolhe arbitrariamente entre registros duplicados do mesmo domínio',async()=>{
  const target={enabled:true,accountId:'1234567890',hostname:'produto.example.com',platform:'gurumedia',productName:'Produto'};
  await assert.rejects(preparePresellTrackingBatch([target],{readToken:()=>({token:'test'}),fetchDomains:async()=>[{hostname:target.hostname,productKey:'produto-conta-7890',platform:'gurumedia'},{hostname:target.hostname,productKey:'outro',platform:'clickbank'}]}),/registros ambíguos/);
});
