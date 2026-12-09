const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const { test } = require('node:test');
const text = readFileSync('src/index.template.html', 'utf8');
const start = text.indexOf('    async function buildOverviewTableSnapshotChunked(');
const end = text.indexOf('    let overviewController=null', start);
assert.ok(start >= 0 && end > start);

function setup() {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const context = { tableRowsByMode: new Map() };
  const state = { database: { diario: [], vendas_provisorias: [] }, totalsMode: 'consolidated' };
  let currentContext = context, billing = { value: 'old' }, blockFinance = null;
  const sandbox = {
    state, AbortController, DOMException, performance,
    overviewProjectionJob: null, overviewBaseLoading: false, overviewProjectionSourcePending: false,
    overviewProjectionSourceLabel: '',
    overviewTableSources: mode => ({ mode, context: currentContext, billingRevenue: billing, guruMediaProjection: null, googleAdsActions: null }),
    overviewTableCacheMatches: (a, b) => !!a && a.context === b.context && a.billingRevenue === b.billingRevenue,
    overviewProjectionContextCurrent: c => c === currentContext,
    overviewTableSourcesCurrent: s => s.context === currentContext && s.billingRevenue === billing,
    overviewProjectionChangedFields: () => [],
    overviewProjectionAbortError: () => Object.assign(new Error('changed'), { name: 'AbortError' }),
    abortOverviewProjectionJob() { sandbox.overviewProjectionJob?.controller.abort(); sandbox.overviewProjectionJob = null; },
    overviewRowsForModeAsync: async (mode, { isCurrent }) => { await gate; if (!isCurrent()) throw sandbox.overviewProjectionAbortError(); return [{}]; },
    overviewSnapshot: () => ({ dates: {} }),
    overviewSnapshotRow: () => ({ campaignId: 'synthetic', billed: billing.value }),
    overviewGuruMediaPauseProtection: () => ({}), googleAdsCaptureSnapshotRetentionLimit: () => 0,
    overviewFirstSaleClicksByCampaign: new Map(), campaignZeroImpressionDays: () => 0,
    ProductDiaryObservations: { automaticPauseCampaignIds: () => [], listAutomaticPauseEvents: () => [], campaignAnalysisIndicators: () => [] },
    mergeOverviewProjectionStats() {}, reportOverviewProjectionProgress() {}, scheduleOverviewProjectionWarmup() {},
    OverviewProjectionScheduler: { map: async (rows, fn, { isCurrent }) => { if (blockFinance) await blockFinance; if (!isCurrent()) throw sandbox.overviewProjectionAbortError(); return { values: rows.map(fn), stats: {} }; } },
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(text.slice(start, end) + '\nthis.prepare=prepareOverviewTableSnapshot;', sandbox);
  return { sandbox, release, setBilling: value => { billing = { value }; }, invalidateBase: () => { currentContext = { tableRowsByMode: new Map() }; }, blockFinance: promise => { blockFinance = promise; } };
}

test('faturamento que chega durante linhas básicas reaproveita o cálculo e usa valor atual', async () => {
  const t = setup();
  const first = t.sandbox.prepare('consolidated');
  t.setBilling('new');
  const second = t.sandbox.prepare('consolidated');
  assert.equal(first, second);
  t.release();
  assert.equal((await first).rows[0].billed, 'new');
});
test('mudança da base invalida a projeção em andamento', async () => {
  const t = setup();
  const first = t.sandbox.prepare('consolidated');
  t.invalidateBase(); t.release();
  await assert.rejects(first, { name: 'AbortError' });
});
test('mudança do faturamento durante a fase financeira rejeita resultado antigo', async () => {
  const t = setup(); let releaseFinance;
  t.blockFinance(new Promise(resolve => { releaseFinance = resolve; }));
  const first = t.sandbox.prepare('consolidated');
  t.release(); await new Promise(resolve => setImmediate(resolve));
  t.setBilling('new'); releaseFinance();
  await assert.rejects(first, { name: 'AbortError' });
});
