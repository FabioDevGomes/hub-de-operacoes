import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

test('grava avaliações por produto na base central e recupera a mais recente',async()=>{
  const source=await readFile(new URL('../src/product-diary/product-traffic.js',import.meta.url),'utf8');
  const data=new Map();let revision=1,nonce=0;
  const fetch=async(path,{body})=>{const input=JSON.parse(body),op=input.operations[0];let result;
    if(op.type==='local_list')result={revision,records:[...data].map(([key,value])=>({key,value})),nextOffset:null};
    else if(op.type==='local_get')result={revision,state:data.has(op.input.key)?'present':'absent'};
    else{data.set(op.input.key,op.input.value);revision++;result={};}
    return {ok:true,json:async()=>({revision,results:[result]})};
  };
  const window={dispatchEvent(){}},context=vm.createContext({window,fetch,CustomEvent:class{},crypto:{getRandomValues(bytes){bytes[0]=++nonce;return bytes}},Date,Map,Array,JSON,Number,Error});
  vm.runInContext(source,context);await window.HubProductTraffic.load();
  await window.HubProductTraffic.save('produto','found');assert.equal(window.HubProductTraffic.get('produto').status,'found');
  await window.HubProductTraffic.save('produto','none');assert.equal(data.size,2);assert.equal(window.HubProductTraffic.get('produto').status,'none');
  await window.HubProductTraffic.save('produto','low');assert.equal(window.HubProductTraffic.get('produto').status,'low');
  await window.HubProductTraffic.save('produto','good');assert.equal(window.HubProductTraffic.get('produto').status,'good');
  await window.HubProductTraffic.load();assert.equal(window.HubProductTraffic.get('produto').status,'good');
  assert.equal([...data.values()].map(JSON.parse).some(row=>row.status==='found'),true);
  await assert.rejects(window.HubProductTraffic.save('produto','invalid'));
  await assert.rejects(window.HubProductTraffic.save('','found'));
});

test('Visão Geral mostra os três níveis e preserva o rótulo dos registros antigos',async()=>{
  const source=await readFile(new URL('../src/overview/view.js',import.meta.url),'utf8');
  const line=source.split('\n').find(row=>row.includes('function trafficMarkup(key)'));
  assert.ok(line);let record={status:'none',at:'2026-11-28T12:00:00Z'};
  const context=vm.createContext({global:{HubProductTraffic:{get:()=>record}},Intl,Date,Number,esc:String});vm.runInContext(line+'\nglobalThis.render=trafficMarkup;',context);
  for(const [status,label] of [['none','Sem tráfego'],['low','Pouco tráfego'],['good','Bom tráfego'],['found','Com tráfego']]){record={...record,status};assert.match(context.render('produto'),new RegExp(label))}
});
