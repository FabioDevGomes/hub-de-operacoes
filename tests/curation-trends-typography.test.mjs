import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const css = await readFile(new URL('src/curadoria/trends-typography.css', root), 'utf8');
const hosts = '#offerSheet [data-panel="trends"],#managerTrendsPanel,#trendsSheetPanel';

test('estilos de Trends permanecem restritos aos painéis correspondentes', () => {
  assert.ok(css.includes(`html body :is(${hosts}){`));
  assert.doesNotMatch(css,/(?:background|color|border|box-shadow):/);
  for (const selector of css.split('}').filter(block=>block.includes('{'))) {
    assert.ok(selector.includes('html body :is('),'cada regra deve ficar restrita aos hosts Trends');
  }
});

test('seis hosts carregam a folha de Trends e o build publica a tipografia', async () => {
  for (const path of ['index.html','gerentes/index.html','top-performance/index.html','hot-offers-ms/index.html','smartadv-offers/index.html','clickbank-top-offers/index.html']) {
    const page = await readFile(new URL(`src/curadoria/${path}`,root),'utf8');
    assert.match(page, /trends-sheet\.css(?:\?[^"']+)?/);
    assert.ok(page.includes(path==='index.html'?'id="trendsSheetPanel"':path==='gerentes/index.html'?'id="managerTrendsPanel"':'data-panel="trends"'));
  }
  assert.match(await readFile(new URL('src/curadoria/trends-sheet.css',root),'utf8'),/@import url\("\.\/trends-typography\.css(?:\?[^"']+)?"\)/);
  assert.equal(await readFile(new URL('dist/curadoria/trends-typography.css',root),'utf8'),css);
});
