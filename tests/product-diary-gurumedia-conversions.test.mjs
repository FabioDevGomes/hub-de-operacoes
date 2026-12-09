import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const context=vm.createContext({window:{},URLSearchParams,Intl,Date});
vm.runInContext(await readFile(new URL('../src/product-diary/domain.js',import.meta.url),'utf8'),context);
test('link usa o dia atual de Brasília e preserva os parâmetros do relatório fornecido',()=>{
  const url=new URL(context.window.ProductDiaryDomain.guruMediaConversionsUrl(new Date('2026-12-02T01:00:00Z')));
  assert.equal(url.origin,'https://stats.gurumedia.com');
  assert.equal(url.pathname,'/reporting/conversions');
  assert.equal(url.searchParams.get('report'),'$timezone_id:80&from=2026-12-01&to=2026-12-01&show_events:true&show_conversions:true&query$filters@;&search_terms@');
  assert.match(context.window.ProductDiaryDomain.guruMediaConversionsUrl(new Date('2026-12-02T12:00:00Z')),/from%3D2026-12-02/);
});
