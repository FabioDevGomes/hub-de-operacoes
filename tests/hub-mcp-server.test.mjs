import test from 'node:test';
import assert from 'node:assert/strict';
import { callHub, handleMessage, hubTools } from '../tools/hub_campaigns_mcp_server.mjs';

test('MCP anuncia consultas e recuperação restrita e responde ao ciclo initialize/list/call', async () => {
  const messages = [];
  const emit = message => messages.push(message);
  const hubCall = async (name, args) => ({ name, args, count: 2 });

  await handleMessage({ jsonrpc: '2.0', id: 1, method: 'initialize' }, { emit, hubCall });
  assert.equal(messages.pop().result.serverInfo.name, 'hub-campaign-analysis');

  await handleMessage({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, { emit, hubCall });
  const listed = messages.pop();
  assert.deepEqual(listed.result.tools.map(tool => tool.name), ['diagnosticar_previas_campanhas','simular_retencao_previas_campanhas','list_gurumedia_tracks','get_auto_pause_status','diagnose_zero_impression_pause_rule','diagnose_reference_competitor_pause_rule','get_storage_inventory','get_auto_pause_diagnostics','recover_interrupted_pause','get_billing_audit','list_campaigns_by_period','get_sales_reconciliation', 'find_campaigns', 'get_campaign_daily_history']);
  assert.deepEqual(Object.keys(listed.result.tools.find(tool => tool.name === 'diagnose_zero_impression_pause_rule').inputSchema.properties), ['campaign_query','offset','limit']);
  assert.ok(listed.result.tools.filter(tool => tool.name !== 'recover_interrupted_pause').every(tool => tool.annotations.readOnlyHint === true));
  assert.equal(listed.result.tools.find(tool => tool.name === 'recover_interrupted_pause').annotations.readOnlyHint, false);
  assert.ok(hubTools.every(tool => tool.inputSchema.additionalProperties === false));

  await handleMessage({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'find_campaigns', arguments: { query: 'StopWatt' } } }, { emit, hubCall });
  const called = messages.pop();
  assert.equal(called.result.isError, false);
  assert.deepEqual(JSON.parse(called.result.content[0].text), { name: 'find_campaigns', args: { query: 'StopWatt' }, count: 2 });
});

test('encaminhamento HTTP MCP só envia a ferramenta e os argumentos para a rota local', async () => {
  let request = null;
  const result = await callHub('find_campaigns', { query: 'StopWatt' }, {
    hubUrl: new URL('http://127.0.0.1:8765/'),
    fetchImpl: async (url, options) => {
      request = { url: String(url), options };
      return { ok: true, json: async () => ({ result: { campaigns: [] } }) };
    },
  });
  assert.equal(request.url, 'http://127.0.0.1:8765/api/mcp/query');
  assert.equal(request.options.method, 'POST');
  assert.deepEqual(JSON.parse(request.options.body), { tool: 'find_campaigns', arguments: { query: 'StopWatt' } });
  assert.deepEqual(result, { campaigns: [] });
});

test('diagnóstico de impressões zero converte o filtro MCP para o campo esperado pela ponte local', async () => {
  let request = null;
  await callHub('diagnose_zero_impression_pause_rule', { campaign_query: 'Lymph Tonic 05', limit: 10, offset: 0 }, {
    hubUrl: new URL('http://127.0.0.1:8765/'),
    fetchImpl: async (url, options) => {
      request = { url: String(url), options };
      return { ok: true, json: async () => ({ result: { campaigns: [] } }) };
    },
  });
  assert.deepEqual(JSON.parse(request.options.body), {
    tool: 'diagnose_zero_impression_pause_rule',
    arguments: { campaignQuery: 'Lymph Tonic 05', limit: 10, offset: 0 },
  });
});

test('falha de consulta aparece como erro de ferramenta MCP sem encerrar o processo', async () => {
  const messages = [];
  await handleMessage({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'get_campaign_daily_history', arguments: {} } }, {
    emit: message => messages.push(message),
    hubCall: async () => { throw new Error('Abra o Hub para consultar o Diário.'); },
  });
  assert.equal(messages[0].result.isError, true);
  assert.equal(messages[0].result.content[0].text, 'Abra o Hub para consultar o Diário.');
});
