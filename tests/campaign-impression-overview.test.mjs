import test from 'node:test';
import assert from 'node:assert/strict';
import {openOverviewFromImpressionNotification} from '../src/google-ads/campaign-impression-notification.mjs';

test('reaproveita o próprio atalho lateral quando disponível',()=>{
  let clicked=0;const document={querySelector:s=>s.includes('frequent')?{click:()=>clicked++}:null};
  openOverviewFromImpressionNotification(document,{});assert.equal(clicked,1);
});
test('solicita à extensão abrir ou ativar a visão geral quando o atalho não está visível',()=>{
  let listener,request,clicked=0;const window={location:{origin:'http://127.0.0.1:8765'},setTimeout:()=>1,clearTimeout(){},addEventListener:(_,fn)=>listener=fn,removeEventListener(){},postMessage:message=>request=message};
  const document={documentElement:{dataset:{hubTabsExtension:'ready'}},querySelector:s=>s.includes('menu-key')?{click:()=>clicked++}:null};
  openOverviewFromImpressionNotification(document,window);
  assert.equal(request.type,'OPEN_OR_ACTIVATE_HUB_SCREEN_TAB');assert.equal(request.targetUrl,'http://127.0.0.1:8765/');
  listener({source:window,origin:window.location.origin,data:{source:'hub-2.0-extension',type:'HUB_SCREEN_TAB_RESULT',requestId:request.requestId,matched:true,currentTab:false}});
  assert.equal(clicked,0);
});
test('envia o identificador interno exato antes de abrir a visão geral',()=>{
  const order=[];let selected;
  const document={querySelector:s=>s.includes('frequent')?{click:()=>order.push('navegação')}:null,dispatchEvent:e=>{selected=e.detail.key;order.push('evento')}};
  class Event { constructor(type,options){this.type=type;this.detail=options.detail;} }
  const window={localStorage:{setItem:(key,value)=>{assert.equal(key,'hub:overview:selected-campaign:v1');assert.equal(value,'internal:cmp_gads_123_456');order.push('salvar')}},CustomEvent:Event};
  openOverviewFromImpressionNotification(document,window,{campaignInternalId:'cmp_gads_123_456'});
  assert.equal(selected,'internal:cmp_gads_123_456');assert.deepEqual(order,['salvar','evento','navegação']);
});
