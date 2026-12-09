import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const context=vm.createContext({window:{}});
vm.runInContext(await readFile(new URL('../src/product-diary/domain.js',import.meta.url),'utf8'),context);
const {sortGeographicRows,geographicAutomaticAttention}=context.window.ProductDiaryDomain;

test('destaca os maiores CPC e gasto por linha, incluindo empates e sem inventar cidade',()=>{
  const a={city:'Flora',cityId:'123',clicks:1,cost:9},b={city:'Boston',cityId:'124',clicks:3,cost:18},c={city:'Dallas',cityId:'125',clicks:2,cost:18},unknown={city:'Não identificada',clicks:1,cost:99},zero={city:'Fitchburg',cityId:'126',clicks:0,cost:0};
  const selected=geographicAutomaticAttention([a,b,c,unknown,zero]);
  assert.equal(selected.has(a),true);assert.equal(selected.has(b),true);assert.equal(selected.has(c),true);assert.equal(selected.has(unknown),false);assert.equal(selected.has(zero),false);
  assert.equal(geographicAutomaticAttention([zero]).size,0);
});

test('ordena datas, texto, métricas e CPC sem alterar as linhas',()=>{
  const rows=[{date:'2026-12-02',country:'Canadá',clicks:2,cost:10},{date:'2026-11-30',country:'Brasil',clicks:1,cost:9},{date:'2026-12-01',country:'Argentina',clicks:0,cost:0}],before=JSON.stringify(rows);
  const values=(key,dir)=>Array.from(sortGeographicRows(rows,key,dir),row=>row.country);
  assert.deepEqual(values('date','asc'),['Brasil','Argentina','Canadá']);
  assert.deepEqual(values('country','asc'),['Argentina','Brasil','Canadá']);
  assert.deepEqual(values('clicks','desc'),['Canadá','Brasil','Argentina']);
  assert.deepEqual(values('cost','asc'),['Argentina','Brasil','Canadá']);
  assert.deepEqual(values('cpc','desc'),['Brasil','Canadá','Argentina']);
  assert.deepEqual(values('cpc','asc'),['Canadá','Brasil','Argentina']);
  assert.equal(JSON.stringify(rows),before);
});

test('salva e recupera coluna e direção, com padrão seguro para dados inválidos',()=>{
  const {readGeographicSort,saveGeographicSort}=context.window.ProductDiaryDomain,values=new Map(),storage={getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,value)};
  assert.equal(readGeographicSort(storage).key,'cost');assert.equal(readGeographicSort(storage).direction,'desc');
  assert.equal(saveGeographicSort(storage,'date','desc'),true);assert.equal(readGeographicSort(storage).key,'date');assert.equal(readGeographicSort(storage).direction,'desc');
  assert.equal(saveGeographicSort(storage,'clicks','asc'),true);assert.equal(readGeographicSort(storage).key,'clicks');assert.equal(readGeographicSort(storage).direction,'asc');
  assert.equal(saveGeographicSort(storage,'unknown','desc'),false);assert.equal(readGeographicSort(storage).key,'clicks');
  const broken={getItem:()=>'{',setItem:()=>{throw Error('indisponível')}};assert.equal(readGeographicSort(broken).key,'cost');assert.equal(saveGeographicSort(broken,'date','desc'),false);
});
