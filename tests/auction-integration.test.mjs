import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mountAuctionShortcut} from '../src/product-diary/auction-shortcut.mjs';
import {openGoogleAdsResourcesViaExtension,readGoogleAdsResourceBookmarksViaExtension} from '../src/google-ads/google-ads-resources-bridge.mjs';

test('Diário encaminha o favorito pela ponte da extensão após copiar o nome',async()=>{
 const nodes=new Map(),handlers=new Set(),calls=[],listeners={};
 const root={querySelector(s){if(!nodes.has(s))nodes.set(s,{textContent:'',disabled:false});return nodes.get(s)},addEventListener(k,f){listeners[k]=f},removeEventListener(){}};
 const window={localStorage:{getItem:()=>null,setItem:()=>{}},location:{origin:'http://127.0.0.1:8765'},crypto:{randomUUID:()=>String(Math.random())},addEventListener(_,f){handlers.add(f)},removeEventListener(_,f){handlers.delete(f)},postMessage(m){calls.push(m);queueMicrotask(()=>{const response=m.type==='SYNC_GOOGLE_ADS_RESOURCE_BOOKMARKS'?{ok:true,campaignBookmarks:[{title:'123-456-7890',url:'https://ads.google.com/aw/campaigns?ocid=123'}],auctionBookmarks:[{url:'https://ads.google.com/aw/insights/auctioninsights?x=1'}]}:{ok:true,opened:true};for(const f of [...handlers])f({source:window,origin:window.location.origin,data:{source:'hub-2.0-extension',type:m.type==='SYNC_GOOGLE_ADS_RESOURCE_BOOKMARKS'?'GOOGLE_ADS_RESOURCE_BOOKMARKS_RESULT':'GOOGLE_ADS_RESOURCES_RESULT',requestId:m.requestId,...response}})})}};
 const document={documentElement:{getAttribute:()=> 'ready'}},copied=[];
 const control=mountAuctionShortcut({root,window,getCurrent:()=>({campaignId:'123',accountId:'1234567890',campaignName:'Campanha completa'}),clipboard:{writeText:async value=>copied.push(value)},bridge:{read:()=>readGoogleAdsResourceBookmarksViaExtension({document,window}),open:args=>openGoogleAdsResourcesViaExtension({document,window,...args})}});
 await new Promise(resolve=>setTimeout(resolve,0));assert.equal(nodes.get('[data-auction-open]').disabled,false);listeners.click({target:{closest:s=>s==='[data-auction-open]'}});await new Promise(resolve=>setTimeout(resolve,0));assert.deepEqual(copied,['Campanha completa']);assert.equal(calls.at(-1).resourceUrl,'https://ads.google.com/aw/insights/auctioninsights?ocid=123');assert.match(nodes.get('[data-auction-status]').textContent,/relatório aberto/i);control.dispose();
});
