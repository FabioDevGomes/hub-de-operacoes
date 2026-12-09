import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../src/product-diary/device-alert.js',import.meta.url),'utf8');
function setup(){const store=new Map(),storage={getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)};const context={localStorage:storage};context.globalThis=context;vm.runInNewContext(source,context);return {api:context.HubDeviceAlert,storage}}
test('o destaque exige cliques, gasto mínimo e ausência de conversões na mesma moeda',()=>{const {api}=setup(),settings=api.readSettings(),commission={value:60,currency:'USD'},row={clicks:16,cost:56930000,conversions:0};assert.equal(api.qualifies(row,commission,'USD',settings),true);assert.equal(api.qualifies({...row,clicks:9},commission,'USD',settings),false);assert.equal(api.qualifies({...row,cost:29990000},commission,'USD',settings),false);assert.equal(api.qualifies({...row,conversions:1},commission,'USD',settings),false);assert.equal(api.qualifies(row,commission,'BRL',settings),false);assert.equal(api.qualifies(row,null,'USD',settings),false);assert.equal(api.qualifies(row,commission,'USD',{...settings,enabled:false}),false)});
