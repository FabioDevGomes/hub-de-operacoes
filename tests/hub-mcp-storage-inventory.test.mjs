import test from 'node:test';
import assert from 'node:assert/strict';
import {getStorageInventory} from '../src/hub-mcp/storage-inventory.mjs';
import {callHub} from '../tools/hub_campaigns_mcp_server.mjs';

test('conta tamanhos sem expor valores, ordena e pagina sem gravar',async()=>{
  const data=new Map([['a','segredo'],['maior','abcdefghijk'],['c','']]);let writes=0;
  const storage={get length(){return data.size},key:i=>[...data.keys()][i]??null,getItem:k=>data.get(k)??null,setItem(){writes++},removeItem(){writes++}};
  const first=await getStorageInventory(storage,async()=>({usage:100,quota:1000}),{limit:2});
  assert.equal(first.localStorage.totalCharacters,25);assert.deepEqual(first.localStorage.items,[{key:'maior',characters:16},{key:'a',characters:8}]);assert.equal(first.localStorage.nextOffset,2);assert.deepEqual(first.originEstimate,{usageBytes:100,quotaBytes:1000});assert.equal(JSON.stringify(first).includes('segredo'),false);assert.equal(writes,0);
  const last=await getStorageInventory(storage,null,{limit:2,offset:2});assert.deepEqual(last.localStorage.items,[{key:'c',characters:1}]);assert.equal(last.localStorage.nextOffset,null);assert.equal(last.originEstimate,null);
});
test('rejeita parâmetros inválidos e informa indisponibilidade de acesso',async()=>{
  for(const args of [{limit:101},{offset:-1},{unexpected:true}])await assert.rejects(getStorageInventory({key(){},getItem(){}},null,args));
  await assert.rejects(getStorageInventory(null,null),/indisponível/);
});
test('encaminha o inventário pela rota existente sem alterar argumentos de outras consultas',async()=>{
  let sent;await callHub('get_storage_inventory',{limit:4},{hubUrl:new URL('http://127.0.0.1:8765'),fetchImpl:async(_url,options)=>{sent=JSON.parse(options.body);return{ok:true,json:async()=>({result:{}})}}});
  assert.deepEqual(sent,{tool:'get_auto_pause_diagnostics',arguments:{limit:4,mode:'storage_inventory'}});
});
