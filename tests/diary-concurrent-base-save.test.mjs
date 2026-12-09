import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const root=new URL('../',import.meta.url),template=readFileSync(new URL('src/index.template.html',root),'utf8');
const context=vm.createContext({structuredClone,console});
vm.runInContext(readFileSync(new URL('src/product-diary/observation-merge.js',root),'utf8'),context);
const merge=context.ProductDiaryObservationMerge.merge;
const plain=value=>structuredClone(value);
const item=(text='',revision=0,events=[],history=[])=>({campanha_id:'campanha-1',data:'2026-12-01',texto:text,revisao:revision,eventos:events,historico:history});
test('preserva eventos confirmados por outra aba e evita duplicação',()=>{
  const stale=item('',0,[{id:'a',tipo:'cpa'}]);
  const latest=item('',0,[{id:'a',tipo:'cpa'},{id:'b',tipo:'budget'}]);
  const out=merge([latest],[stale]);assert.deepEqual(plain(out[0].eventos),latest.eventos);assert.deepEqual(stale.eventos,[{id:'a',tipo:'cpa'}]);
});
test('conserva revisões e bloqueia textos conflitantes sem escolher silenciosamente',()=>{
  const current=item('novo',2,[],[{texto:'antigo',revisao:1}]);
  assert.equal(merge([current],[item('antigo',1)])[0].texto,'novo');
  assert.throws(()=>merge([current],[item('outro',2)]),/outra aba/);
  assert.throws(()=>merge([current],[item('divergente',1)]),/outra aba/);
  assert.throws(()=>merge([item('',0,[{id:'x',valor:1}])],[item('',0,[{id:'x',valor:2}])]),/outra aba/);
});
test('salvamento geral mescla a base mais recente dentro da transação e aborta conflitos',async()=>{
  const start=template.indexOf('async function persistLocalBase('),end=template.indexOf('\n    const MCC_DIARY_BACKFILL_KEY',start);assert.ok(start>=0&&end>start);
  let disk={observacoes_diario:[item('atual',1,[{id:'confirmado'}],[{texto:'',revisao:0}])]},written=null,aborted=false;
  const state={database:{observacoes_diario:[item()]},manifest:null};
  Object.assign(context,{state,ProductDiaryObservationMerge:context.ProductDiaryObservationMerge,localBasePayload:()=>structuredClone(state.database),overviewBaseSessionCache:{invalidate(){},saveGoogleAdsCaptureHistory(){}},ProductCatalog:{normalize:x=>x},getBillingStorage(){throw Error('unexpected')},getPersonalFinanceStorage(){throw Error('unexpected')},googleAdsCaptureSnapshotRetentionLimit:()=>24,invalidateOverviewFirstSaleClickIndex(){},derivedContext(){},renderStatus(){},structuredClone,CampaignDatabase:{mergeGoogleAdsCaptureHistory:()=>[],mergeGoogleAdsCaptureSnapshots:()=>[],pruneGoogleAdsCaptureSnapshots:()=>[]},openLocalDb:async()=>({close(){},transaction(){let tx;const store={get(){const req={};queueMicrotask(()=>req.onsuccess());return Object.assign(req,{result:structuredClone(disk)})},put(value){written=structuredClone(value);queueMicrotask(()=>tx.oncomplete())}};tx={objectStore:()=>store,abort(){aborted=true;queueMicrotask(()=>tx.onabort())}};return tx}})});
  vm.runInContext(`${template.slice(start,end)}\nglobalThis.saveForTest=persistLocalBase`,context);
  await context.saveForTest();assert.equal(written.observacoes_diario[0].texto,'atual');assert.deepEqual(written.observacoes_diario[0].eventos,[{id:'confirmado'}]);assert.deepEqual(state.database.observacoes_diario,written.observacoes_diario);
  disk={observacoes_diario:[item('texto A',2)]};state.database={observacoes_diario:[item('texto B',2)]};written=null;
  await assert.rejects(context.saveForTest(),/outra aba/);assert.equal(aborted,true);assert.equal(written,null);assert.equal(disk.observacoes_diario[0].texto,'texto A');
});
test('preparador preserva evento escrito após a leitura anterior e aborta conflito',async()=>{
  const html=readFileSync(new URL('src/preparador-MCC/index.html',root),'utf8'),start=html.indexOf('function writePanelBase('),end=html.indexOf('\n    const panelClone',start);assert.ok(start>=0&&end>start);
  Object.assign(context,{panelClone:structuredClone,PANEL_BASE_STORE:'bases',PANEL_BASE_KEY:'atual'});vm.runInContext(`${html.slice(start,end)}\nglobalThis.writeForTest=writePanelBase`,context);
  let disk={observacoes_diario:[item('recente',1,[{id:'novo'}],[{texto:'',revisao:0}])]},writes=0;
  const db={transaction(){let tx;const store={get(){const req={result:structuredClone(disk)};queueMicrotask(()=>req.onsuccess());return req},put(value){writes++;disk=structuredClone(value);queueMicrotask(()=>tx.oncomplete())}};tx={objectStore:()=>store,abort(){queueMicrotask(()=>tx.onabort())}};return tx}};
  const saved=await context.writeForTest(db,{observacoes_diario:[item()]});assert.equal(saved.observacoes_diario[0].texto,'recente');assert.equal(disk.observacoes_diario[0].eventos[0].id,'novo');
  disk={observacoes_diario:[item('A',2)]};await assert.rejects(context.writeForTest(db,{observacoes_diario:[item('B',2)]}),/outra aba/);assert.equal(writes,1);assert.equal(disk.observacoes_diario[0].texto,'A');
});
