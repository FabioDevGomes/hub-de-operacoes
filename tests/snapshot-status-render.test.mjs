import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../src/index.template.html', import.meta.url), 'utf8');
const statusLines = source.split(/\r?\n/).filter(line => line.includes('let statusNeedsFullRender=') || line.includes('const renderStatusBeforeApiAutoPills=')).join('\n');
const frame = source.split(/\r?\n/).find(line => line.trimStart().startsWith('onFrame:()=>{if(statusNeedsFullRender'));
const frameExpression = frame.trim().slice('onFrame:'.length).replace(/,$/, '');

test('snapshots atualiza apenas indicadores e recompõe barra ao trocar de tela', () => {
  const events = [], state = {activeView:'google-ads'};
  const context = vm.createContext({state, renderStatus:()=>events.push('completa'), appendGoogleAdsAutoUpdatePills:()=>events.push('api'), baseLoadNotice:{refresh:()=>events.push('aviso')}});
  vm.runInContext(statusLines + '\nthis.frame=' + frameExpression, context);
  context.renderStatus(); context.renderStatus();
  assert.deepEqual(events, ['api','api']);
  state.activeView = 'totals';
  context.frame(); context.frame();
  assert.deepEqual(events, ['api','api','completa','api','aviso','aviso']);
  state.activeView = 'google-ads';
  context.renderStatus();
  state.activeView = 'billing';
  context.frame();
  assert.deepEqual(events.slice(-4), ['api','completa','api','aviso']);
});
