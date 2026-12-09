import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

test('campanha duplicada com letra mantém identidade do produto no lote estimado',async()=>{
 const source=await readFile(new URL('../src/index.template.html',import.meta.url),'utf8');
 const line=source.split('\n').find(value=>value.includes('function accountProductIdentity(')),batchLine=source.split('\n').find(value=>value.includes('function estimatedBatchProductKey('));assert.ok(line);assert.ok(batchLine);
 const context=vm.createContext({testedProductName:c=>c.nome_exibicao});
 vm.runInContext(line+'\n'+batchLine+'\nglobalThis.identity=accountProductIdentity;globalThis.batchKey=estimatedBatchProductKey',context);
 const key=name=>context.batchKey({nome_exibicao:name},{aliases:{}});
 assert.equal(key('Nutrova ClearVue 04B'),key('Nutrova ClearVue 17'));
 assert.equal(key('Nutrova ClearVue 04b'),'nutrova clearvue');
 assert.equal(key('Outro Produto 04B'),'outro produto');
 assert.equal(key('Vitamina B12'),'vitamina b12');
 const domain=vm.createContext({window:{}});vm.runInContext(await readFile(new URL('../src/tested-products/domain.js',import.meta.url),'utf8'),domain);
 context.testedProductName=domain.window.TestedProductsDomain.testedProductName;
 const realKey=name=>context.batchKey({nome_mcc:name},{aliases:{}});
 assert.equal(realKey('02/11 - Nutrova ClearVue 04B (GM-NBB-US/CA/GB/IE/AU/NZ) 60% - U$ 110.00'),realKey('02/11 - Nutrova ClearVue 17 (GM-NBB-US/CA/GB/IE/AU/NZ) 30% - U$ 110.00'));
 assert.equal(context.identity({nome_exibicao:'Nutrova ClearVue 04B'},{aliases:{}}).key,'nutrova clearvue 04b');
});
