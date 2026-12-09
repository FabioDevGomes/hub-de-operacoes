import test from 'node:test';
import assert from 'node:assert/strict';
import {mountClaritySettings} from '../src/copy-ficha/clarity-settings-view.mjs';

test('mostra o estado salvo, rejeita URL e salva um projeto sem enviar a tag',async()=>{
  const fields=Object.fromEntries(['status','feedback','id','enabled','save'].map(key=>[key,{value:'',checked:false,disabled:false,textContent:'',addEventListener(_event,fn){this.onclick=fn}}]));
  const host={innerHTML:'',querySelector(selector){return fields[selector.match(/data-clarity-(\w+)/)[1]]}};
  const calls=[];
  const fetchImpl=async(_url,options)=>{calls.push(options);return {ok:true,json:async()=>options.method==='GET'?{ready:true,enabled:false,projectId:''}:{ready:true,...JSON.parse(options.body)}}};
  mountClaritySettings(host,{fetchImpl});
  await new Promise(resolve=>setImmediate(resolve));
  assert.match(fields.status.textContent,/desativado/);
  fields.enabled.checked=true;fields.id.value='https://clarity.microsoft.com';await fields.save.onclick();
  assert.equal(calls.length,1);
  fields.id.value='abc123';await fields.save.onclick();
  assert.equal(calls.length,2);
  assert.deepEqual(JSON.parse(calls[1].body),{projectId:'abc123',enabled:true});
  assert.match(fields.status.textContent,/abc123.*tag será incluída/);
});
