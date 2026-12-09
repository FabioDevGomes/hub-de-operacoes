import test from 'node:test';
import assert from 'node:assert/strict';
import {clarityRecordingsLink,resolveClarityRecordingsLink} from '../src/product-diary/clarity-link.mjs';

test('monta o filtro observado no Clarity sem parâmetros de rastreamento',()=>{
  const result=new URL(clarityRecordingsLink('projeto123',['https://exemplo.test/']));
  assert.equal(result.origin,'https://clarity.microsoft.com');
  assert.equal(result.pathname,'/projects/view/projeto123/impressions');
  assert.equal(result.searchParams.get('URL'),'2;0;https://exemplo.test/');
  assert.equal(result.searchParams.get('date'),'Last 30 days');
});
test('recusa projeto inválido e URL ausente ou ambígua',()=>{
  assert.equal(clarityRecordingsLink('../outro',['https://exemplo.test/']),null);
  assert.equal(clarityRecordingsLink('id',['https://a.test/','https://b.test/']),null);
  assert.equal(clarityRecordingsLink('id',['https://a.test/?gclid=privado']),null);
});
test('consulta apenas a configuração local e usa a URL identificada',async()=>{
  const calls=[];const result=await resolveClarityRecordingsLink({id:'x'},{getUrls:async()=>['https://exemplo.test/'],fetchImpl:async(url)=>{calls.push(url);return{ok:true,json:async()=>({projectId:'id123'})}}});
  assert.equal(calls[0],'/api/presell/clarity-settings');assert.match(result,/\/id123\/impressions/);
});
