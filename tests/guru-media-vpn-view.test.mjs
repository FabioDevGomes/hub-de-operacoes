import test from 'node:test';
import assert from 'node:assert/strict';
import {mountGuruMediaVpnView} from '../src/curadoria/top-performance/guru-media-vpn-view.mjs';

test('VPN começa em Não, salva Sim/Não e mantém a última seleção ao reabrir',async()=>{
  let offer={offerId:'123'},writes=[];const message={textContent:''};
  const button=value=>({dataset:{vpn:value},attributes:{},classList:{toggle(_name,selected){this.selected=selected}},setAttribute(name,value){this.attributes[name]=value},addEventListener(_type,fn){this.click=fn}});
  const yes=button('true'),no=button('false'),section={querySelectorAll:()=>[yes,no],querySelector:()=>message};
  const root={ownerDocument:{createElement:()=>section},querySelector:()=>({append(){}})};
  const view=mountGuruMediaVpnView({root,getOffer:()=>offer,save:async(id,required)=>{writes.push([id,required]);return {...offer,vpnRequired:required}},onSaved:saved=>{offer=saved}});
  view.load();assert.equal(no.attributes['aria-pressed'],'true');assert.equal(yes.attributes['aria-pressed'],'false');
  yes.click();await new Promise(resolve=>setImmediate(resolve));assert.equal(yes.attributes['aria-pressed'],'true');assert.equal(no.attributes['aria-pressed'],'false');
  view.load();assert.equal(yes.attributes['aria-pressed'],'true');no.click();await new Promise(resolve=>setImmediate(resolve));assert.equal(no.attributes['aria-pressed'],'true');assert.deepEqual(writes,[['123',true],['123',false]]);
});
test('falha ao salvar conserva a escolha anterior',async()=>{
  const offer={offerId:'123',vpnRequired:false},buttons=['true','false'].map(v=>({dataset:{vpn:v},classList:{toggle(){}},setAttribute(name,value){this[name]=value},addEventListener(_type,fn){this.click=fn}})),message={textContent:''},section={querySelectorAll:()=>buttons,querySelector:()=>message},root={ownerDocument:{createElement:()=>section},querySelector:()=>({append(){}})};
  const view=mountGuruMediaVpnView({root,getOffer:()=>offer,save:async()=>{throw Error('falha')}});view.load();buttons[0].click();await new Promise(resolve=>setImmediate(resolve));assert.equal(buttons[1]['aria-pressed'],'true');assert.match(message.textContent,/Não foi possível salvar/);
});
