import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('../src/product-diary/view.js',import.meta.url),'utf8');
const context=vm.createContext({window:{}});
vm.runInContext(source,context);
const {createRenderSnapshotReader}=context.window.ProductDiaryView;

test('reuses only the same campaign within a render and reads changes on later actions',()=>{
  let revision=1,reads=0;
  const reader=createRenderSnapshotReader((name,source,id)=>({name,source,id,revision,read:++reads}));
  reader.run(()=>{const a=reader.read('A','api','1','render');assert.equal(reader.read('A','api','1'),a);assert.equal(reader.read('B','api','2').id,'2');assert.notEqual(reader.read('A','api','1'),a)});
  revision=2;assert.equal(reader.read('A','api','1').revision,2);assert.equal(reader.read('A','api','1').revision,2);assert.equal(reads,5);
});

test('releases render snapshot after failure and asynchronous work reads fresh data',async()=>{
  let revision=1,reads=0;const reader=createRenderSnapshotReader(()=>({revision,read:++reads}));let delayed;
  assert.throws(()=>reader.run(()=>{reader.read('A','api','1');delayed=Promise.resolve().then(()=>reader.read('A','api','1'));throw Error('render failed')}));
  revision=2;assert.equal((await delayed).revision,2);assert.equal(reader.read('A','api','1').revision,2);assert.equal(reads,3);
});

test('presentation reuses only a matching revision and actions always read fresh data',()=>{
  let revision=1,reads=0;const source=(name,kind,id)=>({name,kind,id,revision,read:++reads});source.presentationRevision=()=>[revision];const reader=createRenderSnapshotReader(source);
  reader.run(()=>reader.read('A','api','1'));assert.equal(reader.readPresentation('A','api','1').read,1);assert.equal(reader.read('A','api','1').read,2);
  revision=2;assert.equal(reader.readPresentation('A','api','1').revision,2);reader.run(()=>reader.read('B','api','2'));assert.equal(reader.readPresentation('A','api','1').name,'A');
  assert.throws(()=>reader.run(()=>{reader.read('B','api','2');throw Error('failure')}));assert.notEqual(reader.readPresentation('B','api','2').read,3);
});
