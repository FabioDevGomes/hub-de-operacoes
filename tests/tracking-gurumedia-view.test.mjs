import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test, { after } from 'node:test';
import { normalizeGuruMediaCampaignAttribution } from '../src/tracking/tracking-gurumedia-domain.mjs';
import { TRACKING_TOKEN_STORAGE_KEY } from '../src/tracking/tracking-token-storage.mjs';

const OriginalBroadcastChannel = globalThis.BroadcastChannel;
const channels = new Set();
if (OriginalBroadcastChannel) globalThis.BroadcastChannel = class extends OriginalBroadcastChannel {
  constructor(...args) { super(...args); this.unref(); channels.add(this); }
};
after(() => { for (const channel of channels) channel.close(); globalThis.BroadcastChannel = OriginalBroadcastChannel; });
const { mount, guruMediaConversionStatus, formatGuruMediaSaleTimes } = await import('../src/tracking/tracking-gurumedia-view.mjs');

test('horários exibem Brasil e UTC com mudança de dia e preservam ausência', () => {
  assert.deepEqual(formatGuruMediaSaleTimes('2026-12-02T00:57:28Z'), { brazil: '01/12/2026, 21:57:28', utc: '02/12/2026, 00:57:28' });
  assert.equal(formatGuruMediaSaleTimes(null), null);
  assert.equal(formatGuruMediaSaleTimes('inválido'), null);
});

test('status de conversão distinguem processamento, conclusão e problemas', () => {
  assert.deepEqual(guruMediaConversionStatus('not_sent'), ['Não enviada', 'neutral']);
  assert.deepEqual(guruMediaConversionStatus('validated'), ['Validada', 'neutral']);
  assert.deepEqual(guruMediaConversionStatus('pending'), ['Na fila', 'progress']);
  assert.deepEqual(guruMediaConversionStatus('processing'), ['Enviando', 'progress']);
  assert.deepEqual(guruMediaConversionStatus('accepted'), ['Em processamento', 'progress']);
  assert.deepEqual(guruMediaConversionStatus('processed'), ['Processada', 'success']);
  assert.deepEqual(guruMediaConversionStatus('partial_success'), ['Processamento parcial', 'warning']);
  assert.deepEqual(guruMediaConversionStatus('blocked'), ['Bloqueada', 'warning']);
  assert.deepEqual(guruMediaConversionStatus('rejected'), ['Rejeitada', 'error']);
  assert.deepEqual(guruMediaConversionStatus('unknown'), ['Resultado incerto', 'warning']);
  assert.deepEqual(guruMediaConversionStatus('missing'), ['Não consultado', 'neutral']);
});

test('consulta manual distingue pendência, rejeição e resultado incerto sem reenviar', async () => {
  const oldStorage=globalThis.localStorage,values=new Map([[TRACKING_TOKEN_STORAGE_KEY,'a'.repeat(64)]]);
  globalThis.localStorage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};
  const root=makeRoot(),saleKey='22313904-35a6-4f96-8abf-700b1a1595ea';
  let reply={has_submission:true,status:'accepted',error_code:null},calls=0;
  const controller=mount({root,nowFn:()=>new Date('2026-12-04T12:00:00Z'),
    fetchReport:async()=>({startDate:'2026-12-04',endDate:'2026-12-04',generatedAtUtc:'2026-12-04T12:00:00Z',rows:[],saleDetails:[{saleKey,conversionAtUtc:'2026-12-04T00:59:00Z',receivedAtUtc:'2026-12-04T00:59:00Z',productKey:'x',productLabel:'Produto',presellHost:'example.com',currency:'USD',payoutAmount:'70.00',googleAdsStatus:'accepted'}],summary:{salesCount:1,unmatchedCallbacks:0,ambiguousCallbacks:0}}),
    fetchTrafficReport:async()=>({rows:[]}),readCache:async()=>null,saveCache:async()=>({}),readCampaignAttributions:async()=>new Map(),readTrafficCache:async()=>[],saveTrafficCache:async()=>{},fetchDomains:async()=>[],readDomainAdminToken:()=>({token:'b'.repeat(64)}),syncBilling:async()=>({}),getAccountRows:()=>[],setTimeoutFn:null,clearTimeoutFn:null,
    checkSaleStatus:async()=>{calls++;return reply},validateSale:async()=>({validated:true,manual_send_available:true,field_warnings:0})
  });
  const check=()=>{const button={dataset:{gurumediaAction:'check-google-ads-sale-status',saleKey}};root.fire('click',{target:{closest:selector=>selector==='[data-gurumedia-action]'?button:null}})};
  try{
    controller.activate();for(let i=0;i<30&&!root.innerHTML.includes('Consultar envio no Google');i++)await new Promise(resolve=>setTimeout(resolve,0));
    assert.match(root.innerHTML,/Consultar envio no Google/);check();for(let i=0;i<30&&!root.innerHTML.includes('Google recebeu a solicitação');i++)await new Promise(resolve=>setTimeout(resolve,0));
    assert.doesNotMatch(root.innerHTML,/data-gurumedia-action="send-google-ads-sale"/);
    reply={has_submission:true,status:'unknown',error_code:'status_lookup_failed'};check();for(let i=0;i<30&&!root.innerHTML.includes('Não foi possível confirmar o resultado');i++)await new Promise(resolve=>setTimeout(resolve,0));
    assert.doesNotMatch(root.innerHTML,/data-gurumedia-action="send-google-ads-sale"/);
    reply={has_submission:true,status:'rejected',error_code:'PROCESSING_ERROR'};check();for(let i=0;i<30&&!root.innerHTML.includes('Google informou falha');i++)await new Promise(resolve=>setTimeout(resolve,0));
    assert.match(root.innerHTML,/data-gurumedia-action="validate-google-ads-sale"/);assert.doesNotMatch(root.innerHTML,/data-gurumedia-action="send-google-ads-sale"/);assert.equal(calls,3);
    const validate={dataset:{gurumediaAction:'validate-google-ads-sale',saleKey}};root.fire('click',{target:{closest:selector=>selector==='[data-gurumedia-action]'?validate:null}});
    for(let i=0;i<30&&!root.innerHTML.includes('Validada sem enviar');i++)await new Promise(resolve=>setTimeout(resolve,0));
    assert.match(root.innerHTML,/data-gurumedia-action="send-google-ads-sale"/);
  }finally{controller.destroy();if(oldStorage===undefined)delete globalThis.localStorage;else globalThis.localStorage=oldStorage}
});

function makeRoot() {
  const listeners = new Map();
  return {
    isConnected: true,
    ownerDocument: null,
    innerHTML: '',
    addEventListener(type, handler) { listeners.set(type, handler); },
    fire(type, event) { return listeners.get(type)?.(event); },
    querySelector() { return null; },
  };
}

function clickAction(action) {
  const button = { dataset: { gurumediaAction: action } };
  return { target: { closest: selector => selector === '[data-gurumedia-action]' ? button : null } };
}

test('oculta e reexibe Track pausada sem remover seus dados dos totais', async () => {
  const oldStorage = globalThis.localStorage, values = new Map([[TRACKING_TOKEN_STORAGE_KEY, 'a'.repeat(64)]]);
  globalThis.localStorage = { getItem: key => values.get(key) ?? null, setItem: (key,value) => values.set(key,value) };
  const root = makeRoot();
  let active = false;
  const row = {dateUtc:'2026-12-02',productKey:'produto-conta-9737',productLabel:'Produto - conta 9737',presellHost:'exemplo.shop',pageViews:7,outboundClicks:2,trafficSource:'Google Ads'};
  const controller = mount({
    root, nowFn: () => new Date('2026-12-02T12:00:00Z'),
    fetchReport: async () => ({startDate:'2026-12-02',endDate:'2026-12-02',generatedAtUtc:'2026-12-02T12:00:00Z',rows:[],saleDetails:[],summary:{salesCount:0,unmatchedCallbacks:0,ambiguousCallbacks:0}}),
    fetchTrafficReport: async () => ({startDate:'2026-12-02',endDate:'2026-12-02',generatedAtUtc:'2026-12-02T12:00:00Z',rows:[row]}),
    readCache:async()=>null, saveCache:async()=>({savedAtUtc:'2026-12-02T12:00:00Z'}), readCampaignAttributions:async()=>new Map(),
    readTrafficCache:async()=>[], saveTrafficCache:async()=>{}, fetchDomains:async()=>[], readDomainAdminToken:()=>({token:''}),
    syncBilling:async()=>({inserted:0,updated:0,unchanged:0}),
    getAccountRows:()=>[{product:'Produto',account:'761-756-9737',status:active?'ativa':'pausada'}],
    setTimeoutFn:null, clearTimeoutFn:null,
  });
  const clickRow = action => {const button={dataset:{gurumediaAction:action,trafficIndex:'0'}};root.fire('click',{target:{closest:selector=>selector==='[data-gurumedia-action]'?button:null}})};
  try {
    controller.activate();
    for(let i=0;i<30&&!root.innerHTML.includes('data-traffic-index="0"');i++) await new Promise(resolve=>setTimeout(resolve,0));
    assert.match(root.innerHTML,/data-gurumedia-action="hide-track"/);
    clickRow('hide-track');
    assert.doesNotMatch(root.innerHTML,/data-gurumedia-action="hide-track"/);
    assert.match(root.innerHTML,/Mostrar Tracks ocultas \(1\)/);
    assert.match(root.innerHTML,/Visitas · page_view<\/span><strong>7<\/strong>/);
    root.fire('click',clickAction('toggle-hidden-tracks'));
    assert.match(root.innerHTML,/data-gurumedia-action="show-track"/);
    clickRow('show-track');
    assert.match(root.innerHTML,/data-gurumedia-action="hide-track"/);
    clickRow('hide-track');
    active = true;
    root.fire('click',clickAction('toggle-hidden-tracks'));
    assert.match(root.innerHTML,/Produto - conta 9737/);
  } finally { controller.destroy(); if(oldStorage===undefined) delete globalThis.localStorage; else globalThis.localStorage=oldStorage; }
});

test('configurações do postback começam recolhidas e podem ser exibidas sem perder os valores', () => {
  const root = makeRoot();
  const controller = mount({
    root,
    getAccountRows: () => [],
    readActionSettings: () => ({ settings: [], invalid: false, available: true }),
    setTimeoutFn: null,
    clearTimeoutFn: null,
  });

  try {
    assert.match(root.innerHTML, /data-gurumedia-action="toggle-postback-config"[^>]*aria-expanded="false">Exibir configurações/);
    assert.match(root.innerHTML, /id="guruMediaPostbackConfig" class="tracking-connection-config" hidden>/);

    root.fire('input', { target: { id: 'guruMediaOfferIdMacro', value: '{offerid}' } });
    root.fire('click', clickAction('toggle-postback-config'));

    assert.match(root.innerHTML, /data-gurumedia-action="toggle-postback-config"[^>]*aria-expanded="true">Recolher configurações/);
    assert.match(root.innerHTML, /id="guruMediaPostbackConfig" class="tracking-connection-config">/);
    assert.match(root.innerHTML, /id="guruMediaOfferIdMacro"[^>]*value="\{offerid\}"/);

    root.fire('click', clickAction('toggle-postback-config'));
    assert.match(root.innerHTML, /aria-expanded="false">Exibir configurações/);
    assert.match(root.innerHTML, /id="guruMediaPostbackConfig" class="tracking-connection-config" hidden>/);
  } finally {
    controller.destroy();
  }
});

test('normaliza diagnóstico de clique sem expor o GCLID completo', () => {
  const row = {
    received_at_utc: '2026-11-15T14:12:37.000Z',
    conversion_at_utc: '2026-11-15T14:12:37.000Z',
    product_key: 'power-heat-pro-conta-9827',
    product_label: 'Power Heat Pro - conta 9827',
    presell_host: 'getpowerheatpro-de.homeandlifeinsights.shop',
    offer_name: 'Power Heat Pro - German Page',
    currency: 'USD',
    payout_amount: '107.00',
    status: 'no_match',
    campaign_id: null,
    campaign_name: null,
    error_code: null,
    click_at_utc: '2026-11-15T14:01:22.123Z',
    gclid_masked: '…Ab1234',
  };
  const report = normalizeGuruMediaCampaignAttribution({
    ok: true,
    schema_version: 1,
    report_type: 'campaign_attribution',
    generated_at_utc: '2026-11-15T14:23:21Z',
    start_date: '2026-11-15',
    end_date: '2026-11-15',
    summary: { matched_count: 0, no_match_count: 1, missing_gclid_count: 0, ambiguous_count: 0, lookup_error_count: 0, not_queried_count: 0 },
    query_count: 2,
    account_timezone_query_count: 1,
    click_view_query_count: 1,
    truncated: false,
    rows: [row],
  }, { startDate: '2026-11-15', endDate: '2026-11-15' });

  assert.equal(report.rows[0].campaignAttribution.clickAtUtc, row.click_at_utc);
  assert.equal(report.rows[0].campaignAttribution.gclidMasked, row.gclid_masked);
  assert.equal(Object.hasOwn(report.rows[0].campaignAttribution, 'gclid'), false);
  assert.throws(() => normalizeGuruMediaCampaignAttribution({
    ok: true,
    schema_version: 1,
    report_type: 'campaign_attribution',
    generated_at_utc: '2026-11-15T14:23:21Z',
    start_date: '2026-11-15',
    end_date: '2026-11-15',
    summary: { matched_count: 0, no_match_count: 1, missing_gclid_count: 0, ambiguous_count: 0, lookup_error_count: 0, not_queried_count: 0 },
    query_count: 2,
    account_timezone_query_count: 1,
    click_view_query_count: 1,
    truncated: false,
    rows: [{ ...row, gclid_masked: 'FULL-GCLID-VALUE' }],
  }, { startDate: '2026-11-15', endDate: '2026-11-15' }));
});

test('atualizar vendas também renova o cache de Tracks que a Curadoria lê', async () => {
  const previousStorage = globalThis.localStorage;
  const values = new Map([[TRACKING_TOKEN_STORAGE_KEY, 'a'.repeat(64)]]);
  globalThis.localStorage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  const root = makeRoot();
  let fetchedWith = '';
  let savedDomains = null;
  let savedReport = false;
  const controller = mount({
    root,
    fetchReport: async () => ({ startDate: '2026-11-01', endDate: '2026-11-15', generatedAtUtc: '2026-11-15T14:00:00Z', rows: [], saleDetails: [], summary: { salesCount: 0, unmatchedCallbacks: 0, ambiguousCallbacks: 0 } }),
    fetchTrafficReport: async () => ({ rows: [] }),
    readCache: async () => null,
    readCampaignAttributions: async () => new Map(),
    saveCache: async () => { savedReport = true; return { savedAtUtc: '2026-11-15T14:00:00.000Z' }; },
    readTrafficCache: async () => [],
    saveTrafficCache: async () => {},
    fetchDomains: async token => { fetchedWith = token; return [{ hostname: 'sample.example', productKey: 'sample-product', platform: 'gurumedia', offerId: 'offer-1' }]; },
    saveDomainCache: rows => { savedDomains = rows; return { saved: true, updatedAtUtc: '2026-11-15T14:00:00.000Z' }; },
    readDomainAdminToken: () => ({ token: 'b'.repeat(64) }),
    syncBilling: async () => ({ inserted: 0, updated: 0, unchanged: 0 }),
    getAccountRows: () => [],
    setTimeoutFn: null,
    clearTimeoutFn: null,
  });

  try {
    root.fire('click', clickAction('refresh'));
    for (let attempt = 0; attempt < 20 && (!savedDomains || !savedReport); attempt += 1) await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(fetchedWith, 'b'.repeat(64));
    assert.equal(savedDomains?.[0]?.hostname, 'sample.example');
    assert.equal(savedReport, true);
    assert.doesNotMatch(root.innerHTML, /Lista de Tracks atualizada para a Curadoria/);
    assert.doesNotMatch(root.innerHTML, /Faturamento local: 0 nova/);
    assert.doesNotMatch(root.innerHTML, /syncBilling is not a function/);
  } finally {
    controller.destroy();
    if (previousStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = previousStorage;
  }
});

test('reaplica a atribuição ClickView salva ao abrir o relatório sem fazer nova consulta ClickView', async () => {
  const previousStorage = globalThis.localStorage;
  const values = new Map([[TRACKING_TOKEN_STORAGE_KEY, 'a'.repeat(64)]]);
  globalThis.localStorage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  const root = makeRoot();
  const saleKey = '22313904-35a6-4f96-8abf-700b1a1595ea';
  const campaignAttribution = {
    status: 'matched',
    campaignId: '24464253560',
    campaignName: 'Power Heat Pro DE02 15 (GM-NBB-DE) 50% - U$ 107.00',
    errorCode: null,
    clickAtUtc: '2026-11-15T14:10:26.000Z',
    gclidMasked: '…Ab1234',
  };
  const controller = mount({
    root,
    nowFn: () => new Date('2026-11-16T14:00:00.000Z'),
    fetchReport: async () => ({
      startDate: '2026-11-16', endDate: '2026-11-16', generatedAtUtc: '2026-11-16T14:00:00.000Z',
      rows: [], saleDetails: [{
        saleKey, conversionAtUtc: '2026-11-15T14:12:37.000Z', receivedAtUtc: '2026-11-15T14:12:37.000Z',
        productKey: 'power-heat-pro-conta-9827', productLabel: 'Power Heat Pro - conta 9827',
        presellHost: 'getpowerheatpro-de.homeandlifeinsights.shop', offerName: 'Power Heat Pro - German Page',
        currency: 'USD', payoutAmount: '107.00', campaignAttribution: { status: 'not_checked' },
      }],
      summary: { salesCount: 1, unmatchedCallbacks: 0, ambiguousCallbacks: 0 },
    }),
    fetchTrafficReport: async () => ({ rows: [] }),
    readCache: async () => null,
    saveCache: async () => ({ savedAtUtc: '2026-11-16T14:00:00.000Z' }),
    readCampaignAttributions: async () => new Map([[saleKey, campaignAttribution]]),
    readTrafficCache: async () => [],
    saveTrafficCache: async () => {},
    fetchDomains: async () => [],
    readDomainAdminToken: () => ({ token: '' }),
    syncBilling: async () => ({ inserted: 0, updated: 0, unchanged: 0 }),
    getAccountRows: () => [],
    setTimeoutFn: null,
    clearTimeoutFn: null,
  });

  try {
    controller.activate();
    for (let attempt = 0; attempt < 30 && !root.innerHTML.includes(campaignAttribution.campaignName); attempt += 1) {
      await new Promise(resolve => setTimeout(resolve, 0));
    }
    assert.match(root.innerHTML, /Power Heat Pro DE02 15 \(GM-NBB-DE\) 50% - U\$ 107\.00<span class="tracking-muted-value">ID 24464253560<\/span>/);
  } finally {
    controller.destroy();
    if (previousStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = previousStorage;
  }
});

test('o build publica a tela GuruMedia com a versão de módulo atualizada', async () => {
  const [html, sourceIndex, sourceView, distView] = await Promise.all([
    readFile(new URL('../dist/index.html', import.meta.url), 'utf8'),
    readFile(new URL('../src/index.template.html', import.meta.url), 'utf8'),
    readFile(new URL('../src/tracking/tracking-gurumedia-view.mjs', import.meta.url), 'utf8'),
    readFile(new URL('../dist/tracking/tracking-gurumedia-view.mjs', import.meta.url), 'utf8'),
  ]);
  const moduleVersion = sourceIndex.match(/import\('\.\/tracking\/tracking-gurumedia-view\.mjs\?v=(\d+)'\)/)?.[1];
  assert.ok(moduleVersion, 'o template declara uma versão de cache para a tela GuruMedia');
  assert.ok(html.includes(`import('./tracking/tracking-gurumedia-view.mjs?v=${moduleVersion}')`));
  assert.ok(sourceView.includes('Clique Google / GCLID mascarado'));
  assert.equal(distView, sourceView);
});
