import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {test} from 'node:test';
const ctx=vm.createContext({window:{},URLSearchParams,encodeURIComponent});
vm.runInContext(await readFile(new URL('../src/view-registry.js',import.meta.url),'utf8'),ctx);
vm.runInContext(await readFile(new URL('../src/navigation-controller.js',import.meta.url),'utf8'),ctx);
test('a navegação preserva a entrega e a escolha antes de abrir a Pré-sell',()=>{
 const location={pathname:'/',search:'?view=copy&campaign_delivery_id=delivery-123&presell_type=robusta'};let seen='';
 const history={replaceState:(_s,_t,url)=>{location.search=new URL(url,'http://localhost').search}};
 const document={body:{classList:{toggle(){}}},getElementById(){return null},defaultView:{}};
 const state={activeView:'copy-ficha'};
 const entries={copy:{render(){seen=location.search}}};
 const controller=ctx.window.PanelNavigation.create({registry:ctx.window.PanelViews,document,history,location,state,entries});
 controller.open('copy');
 const params=new URLSearchParams(seen);
 assert.equal(params.get('campaign_delivery_id'),'delivery-123');
 assert.equal(params.get('presell_type'),'robusta');
});
