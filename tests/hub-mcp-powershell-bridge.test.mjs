import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { createServer } from 'node:net';

test('ponte PowerShell atende consulta em paralelo e restringe origens', { timeout: 30000 }, async () => {
  const probe = createServer();
  await new Promise((resolve, reject) => { probe.once('error', reject); probe.listen(0, '127.0.0.1', resolve); });
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  const origin = `http://127.0.0.1:${port}`;
  const server = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'scripts/serve-panel.ps1', '-Port', String(port)], { windowsHide: true, stdio: 'ignore' });
  const post = (path, body, headers = {}) => fetch(origin + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  try {
    let health;
    for (let i = 0; i < 80; i++) { try { health = await fetch(origin + '/api/presell/health'); break; } catch { await delay(100); } }
    assert.ok(health, 'servidor isolado iniciou');
    assert.equal((await health.json()).mcpBridgeApi, true);
    const bridge_id = randomUUID();
    assert.equal((await post('/api/mcp/bridge/poll', { bridge_id }, { Origin: 'http://evil.example' })).status, 403);
    assert.equal((await post('/api/mcp/query', { tool: 'find_campaigns', arguments: { query: 'A' } }, { Origin: origin })).status, 403);
    assert.equal((await post('/api/mcp/bridge/poll', { bridge_id }, { Origin: origin })).status, 204);
    const query = post('/api/mcp/query', { tool: 'find_campaigns', arguments: { query: 'A' } });
    await delay(100);
    const poll = await post('/api/mcp/bridge/poll', { bridge_id }, { Origin: origin });
    assert.equal(poll.status, 200);
    const { request } = await poll.json();
    assert.equal(request.tool, 'find_campaigns');
    assert.equal((await post('/api/mcp/bridge/respond', { bridge_id: randomUUID(), request_id: request.request_id }, { Origin: origin })).status, 404);
    assert.equal((await post('/api/mcp/bridge/respond', { bridge_id, request_id: request.request_id, result: { campaigns: [] } }, { Origin: origin })).status, 200);
    assert.deepEqual((await (await query).json()).result, { campaigns: [] });
    const reconciliation = post('/api/mcp/query', { tool:'get_sales_reconciliation', arguments:{ campaign:{ name:'Campanha A' } } });
    await delay(100);
    const next = await (await post('/api/mcp/bridge/poll', { bridge_id }, { Origin:origin })).json();
    assert.equal(next.request.tool, 'get_sales_reconciliation');
    assert.equal((await post('/api/mcp/bridge/respond', { bridge_id, request_id:next.request.request_id, result:{ campaign:'Campanha A' } }, { Origin:origin })).status,200);
    assert.deepEqual((await (await reconciliation).json()).result,{campaign:'Campanha A'});
    const zeroImpressionDiagnostic = post('/api/mcp/query', { tool: 'diagnose_zero_impression_pause_rule', arguments: { campaignQuery: 'Lymph Tonic 05' } });
    await delay(100);
    const diagnosticPoll = await (await post('/api/mcp/bridge/poll', { bridge_id }, { Origin: origin })).json();
    assert.equal(diagnosticPoll.request.tool, 'diagnose_zero_impression_pause_rule');
    assert.deepEqual(diagnosticPoll.request.arguments, { campaignQuery: 'Lymph Tonic 05' });
    assert.equal((await post('/api/mcp/bridge/respond', { bridge_id, request_id: diagnosticPoll.request.request_id, result: { campaigns: [] } }, { Origin: origin })).status, 200);
    assert.deepEqual((await (await zeroImpressionDiagnostic).json()).result, { campaigns: [] });
    assert.equal((await post('/api/mcp/query', { tool: 'delete', arguments: {} })).status, 400);
  } finally { server.kill(); }
});
