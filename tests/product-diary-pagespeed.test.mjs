import {test} from 'node:test';
import assert from 'node:assert/strict';
import {uniquePresellUrl,parsePageSpeed,runPageSpeed,latestPageSpeed} from '../src/product-diary/pagespeed.mjs';

test('indicador usa a análise mais recente da campanha e pré-sell, inclusive zero',()=>{
  const url='https://page.example/',prefix='hub:product-diary:pagespeed:v1:',key=device=>prefix+encodeURIComponent('42')+':'+encodeURIComponent(url)+':'+device;
  const rows=new Map([[key('mobile'),JSON.stringify({url,device:'mobile',savedAt:'2026-12-03T12:00:00Z',result:{score:91}})],[key('desktop'),JSON.stringify({url,device:'desktop',savedAt:'2026-12-03T13:00:00Z',result:{score:0}})]]),storage={getItem:key=>rows.get(key)||null};
  assert.equal(latestPageSpeed('42',url,storage).result.score,0);
  assert.equal(latestPageSpeed('43',url,storage),null);
  assert.equal(latestPageSpeed('42','https://other.example/',storage),null);
  rows.set(key('desktop'),'{invalid');assert.equal(latestPageSpeed('42',url,storage).result.score,91);
});

test('só identifica uma pré-sell HTTPS inequívoca',()=>{
  assert.equal(uniquePresellUrl(['https://page.example/','https://page.example/']),'https://page.example/');
  assert.equal(uniquePresellUrl(['https://page.example/','https://other.example/']),null);
  for(const value of ['http://page.example/','https://user:pass@page.example/','https://page.example/?secret=x','https://page.example/path'])assert.equal(uniquePresellUrl([value]),null);
});
test('consulta sob demanda usa marcador de teste e interpreta métricas',async()=>{
  let target;const response={lighthouseResult:{categories:{performance:{score:.78}},audits:{'largest-contentful-paint':{displayValue:'3,1 s'},'cumulative-layout-shift':{displayValue:'0,04'},images:{title:'Otimizar imagens',score:.4,scoreDisplayMode:'numeric',details:{overallSavingsMs:600}}}}};
  const result=await runPageSpeed('https://page.example/','mobile',{fetchImpl:async url=>{target=new URL(url);return{ok:true,json:async()=>response}}});
  assert.equal(target.hostname,'www.googleapis.com');assert.equal(target.searchParams.get('url'),'https://page.example/?hub_test=1');assert.equal(target.searchParams.get('strategy'),'mobile');
  assert.deepEqual(result,{score:78,lcp:'3,1 s',ttfb:'Indisponível',cls:'0,04',issues:['Otimizar imagens']});
});
test('erros e dados ausentes não viram resultados fictícios',async()=>{
  assert.throws(()=>parsePageSpeed({}),/nota/);
  await assert.rejects(runPageSpeed('https://page.example/','desktop',{fetchImpl:async()=>({ok:false,status:429})}),/limite/);
  await assert.rejects(runPageSpeed('http://page.example/','mobile',{fetchImpl:async()=>{throw Error('não deveria consultar')}}),/inválido/);
});
test('chave opcional é enviada apenas à API do Google',async()=>{
  let target;await runPageSpeed('https://page.example/','desktop',{apiKey:'test-key',fetchImpl:async url=>{target=new URL(url);return{ok:true,json:async()=>({lighthouseResult:{categories:{performance:{score:.9}},audits:{}}})}}});
  assert.equal(target.hostname,'www.googleapis.com');assert.equal(target.searchParams.get('key'),'test-key');assert.equal(new URL(target.searchParams.get('url')).searchParams.has('key'),false);
});
test('erro da chave é identificado sem expor resposta ou credenciais',async()=>{
  const fetchImpl=async()=>({ok:false,status:400,json:async()=>({error:{details:[{reason:'API_KEY_INVALID',message:'segredo'}]}})});
  await assert.rejects(runPageSpeed('https://page.example/','mobile',{apiKey:'segredo',fetchImpl}),error=>/chave.*inválida/.test(error.message)&&!error.message.includes('segredo'));
});
