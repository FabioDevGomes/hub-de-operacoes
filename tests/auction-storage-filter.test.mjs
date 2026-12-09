import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mountAuctionShortcut} from '../src/product-diary/auction-shortcut.mjs';

test('somente alterações de alertas relevantes consultam a campanha e atualizam o atalho',async()=>{
  const listeners={},stored=new Map(),button={disabled:false,classList:{toggle(){}}},status={textContent:''};let reads=0;
  const storage={getItem:key=>stored.get(key)??null,setItem:(key,value)=>stored.set(key,value)};
  const window={location:{origin:'http://localhost'},localStorage:storage,addEventListener:(type,fn)=>{listeners[type]=fn},removeEventListener(){}};
  const root={querySelector:s=>s==='[data-auction-open]'?button:s==='[data-auction-status]'?status:null,addEventListener(){},removeEventListener(){}};
  const current={campaignId:'1',accountId:'1234567890',campaignName:'Campanha',clicks:1};
  const control=mountAuctionShortcut({root,window,storage,getCurrent:()=>{reads++;return current},bridge:{read:async()=>({ok:true,auctionBookmarks:[],campaignBookmarks:[]})},clipboard:{}});
  await Promise.resolve();await Promise.resolve();reads=0;
  listeners.storage({key:'hub:outra-funcionalidade'});listeners.storage({key:null});assert.equal(reads,0);
  const key=c=>'hub:auction-alert:v2:'+encodeURIComponent(JSON.stringify([c.campaignId,c.accountId,c.campaignName]));
  listeners.storage({key:key({...current,campaignId:'2'})});assert.equal(reads,1);
  reads=0;listeners.storage({key:key(current)});assert.equal(reads,2);
  reads=0;listeners.storage({key:'hub:auction-alert:global-settings:v1'});assert.equal(reads,1);
  control.dispose();
});

test('retorno assíncrono de favoritos usa uma leitura da campanha atual',async()=>{
  let release,reads=0,current={campaignId:'1',accountId:'1234567890',campaignName:'A',clicks:1};
  const pending=new Promise(resolve=>{release=resolve}),storage={getItem:()=>null},button={disabled:false,classList:{toggle(){}}};
  const window={location:{origin:'http://localhost'},localStorage:storage,addEventListener(){},removeEventListener(){}};
  const root={querySelector:s=>s==='[data-auction-open]'?button:null,addEventListener(){},removeEventListener(){}};
  const control=mountAuctionShortcut({root,window,storage,getCurrent:()=>{reads++;return current},bridge:{read:()=>pending},clipboard:{}});
  current={campaignId:'2',accountId:'1234567890',campaignName:'B',clicks:2};
  release({ok:true,auctionBookmarks:[{url:'https://ads.google.com/aw/insights/auctioninsights'}],campaignBookmarks:[{title:'123-456-7890',url:'https://ads.google.com/aw/campaigns?ocid=123'}]});
  await Promise.resolve();await Promise.resolve();assert.equal(reads,1);assert.equal(button.disabled,false);control.dispose();
});
