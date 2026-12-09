import test from 'node:test';
import assert from 'node:assert/strict';
import {mountAnalyticsSettings} from '../src/copy-ficha/analytics-settings-view.mjs';
test('mostra estado global e salva somente um ID válido para páginas novas',async()=>{
 const fields=Object.fromEntries(['status','feedback','id','enabled','save'].map(key=>[key,{value:'',checked:false,disabled:false,textContent:'',addEventListener(_event,fn){this.onclick=fn}}]));
 const host={innerHTML:'',querySelector(selector){return fields[selector.match(/data-(\w+)/)[1]]}},calls=[];
 mountAnalyticsSettings(host,{fetchImpl:async(_url,options)=>{calls.push(options);return {ok:true,json:async()=>options.method==='GET'?{ready:true,enabled:false,measurementId:''}:{ready:true,...JSON.parse(options.body)}}}});
 await new Promise(resolve=>setImmediate(resolve));assert.match(fields.status.textContent,/desativado/);assert.match(host.innerHTML,/somente nas novas pré-sells/);
 fields.enabled.checked=true;fields.id.value='https://example.com';await fields.save.onclick();assert.equal(calls.length,1);
 fields.id.value='g-test12345';await fields.save.onclick();assert.equal(calls.length,2);assert.deepEqual(JSON.parse(calls[1].body),{measurementId:'G-TEST12345',enabled:true});assert.match(fields.status.textContent,/ativado/);
});
