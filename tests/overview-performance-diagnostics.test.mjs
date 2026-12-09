import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import test from 'node:test';

const source = await readFile(new URL('../src/overview/performance-diagnostics.js', import.meta.url), 'utf8');

test('mantém o diagnóstico ativo se a navegação limpar overviewPerf antes de montar a Visão Geral', () => {
  const browser = {
    location: { search: '?overviewPerf=1' },
    performance: { now: () => 0 },
    addEventListener() {},
  };
  const context = vm.createContext({ window: browser, URLSearchParams });
  vm.runInContext(source, context);

  // A navegação inicial normaliza a URL antes de montar a view.
  browser.location.search = '?view=totals';

  const status = { textContent: '' };
  const report = { hidden: true, textContent: '' };
  const panel = {
    hidden: true,
    querySelector(selector) { return selector === '[data-perf-status]' ? status : report; },
    addEventListener() {},
  };
  const document = {
    defaultView: browser,
    visibilityState: 'visible',
    addEventListener() {},
  };
  browser.requestAnimationFrame = () => {};
  const root = { ownerDocument: document, querySelector: () => panel };

  const diagnostics = browser.HubOverviewPerformanceDiagnostics.create({ root, state: { activeView: 'totals' } });

  assert.equal(diagnostics.enabled, true);
  assert.equal(panel.hidden, false);
  assert.match(status.textContent, /amostras em memória/);
});

test('invalidação registra somente nomes permitidos de dependências', () => {
  let click;
  const browser={location:{search:'?overviewPerf=1'},performance:{now:()=>100},addEventListener(){},requestAnimationFrame(){}};
  const context=vm.createContext({window:browser,URLSearchParams});vm.runInContext(source,context);
  const report={hidden:true,textContent:''},status={textContent:''},panel={hidden:true,querySelector(selector){return selector==='[data-perf-status]'?status:report},addEventListener(type,listener){if(type==='click')click=listener}};
  const document={defaultView:browser,visibilityState:'visible',addEventListener(){}};
  browser.HubOverviewPerformanceDiagnostics.create({root:{ownerDocument:document,querySelector:()=>panel},state:{activeView:'totals'}});
  browser.HubOverviewPerformanceDiagnostics.recordProjectionInvalidation({mode:'d0',cause:'source-changed',changed:['firstSaleClicks','database','private-campaign-name']});
  click({target:{closest:()=>({dataset:{perfAction:'summary'}})}});
  const event=JSON.parse(report.textContent).events.find(item=>item.type==='projection-invalidation');
  assert.deepEqual(event.changed,['firstSaleClicks','database']);assert.equal(event.cause,'source-changed');assert.equal(event.mode,'d0');
});
