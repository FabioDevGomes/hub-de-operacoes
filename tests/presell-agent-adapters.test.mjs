import test from 'node:test';
import assert from 'node:assert/strict';
import { makeAgentAdapters } from '../src/copy-ficha/presell-agent-adapters.mjs';

test('análise e preparação usam a mesma conta, domínio e chave de Track', async () => {
  const requests = [];
  const adapters = makeAgentAdapters({ confirm: () => true, queue: () => ({}), fetchImpl: async (url, options) => {
    requests.push({ url, body: JSON.parse(options.body) });
    return { ok: true, json: async () => url.endsWith('preflight') ? { ready: true, fingerprint: 'hash' } : { ready: true, pages: [{ ready: true }] } };
  } });
  const plan = await adapters.preflight({ product: 'Produto', sourceDirectory: 'C:/base', targets: [{ accountId: '123-456-7890', hpanelDomain: 'example.com', hostname: 'https://produto.example.com' }] });
  const key = plan.payload.targets[0].productKey;
  await adapters.materialize({ plan, registrations: [{ accountId: '1234567890', hostname: 'produto.example.com', productKey: key }] });
  assert.equal(requests[1].body.fingerprint, 'hash');
  assert.deepEqual(requests[1].body.targets, requests[0].body.targets);
  assert.equal(requests[1].body.confirmed, true);
  await assert.rejects(adapters.materialize({ plan, registrations: [{ accountId: '1234567890', hostname: 'outra.example.com', productKey: key }] }));
  assert.equal(requests.length, 2);
});

test('falha parcial preserva as páginas retornadas para recuperação', async () => {
  const adapters = makeAgentAdapters({ confirm: () => true, queue: () => ({}), fetchImpl: async () => ({ ok: true, json: async () => ({ ready: false, error: 'falha', pages: [{ sourceDirectory: 'pagina' }] }) }) });
  const plan = { payload: { targets: [{ accountId: '1234567890', hostname: 'produto.example.com', productKey: 'produto-conta-7890' }] }, fingerprint: 'x' };
  await assert.rejects(adapters.materialize({ plan, registrations: [{ accountId: '1234567890', hostname: 'produto.example.com', productKey: 'produto-conta-7890' }] }), error => error.pages.length === 1);
});

test('com link de afiliado recusa servidor antigo que não confirmou sua análise',async()=>{
  const adapters=makeAgentAdapters({confirm:()=>true,queue:()=>({}),fetchImpl:async()=>({ok:true,json:async()=>({ready:true,fingerprint:'hash'})})});
  await assert.rejects(adapters.preflight({product:'Produto',sourceDirectory:'C:/base',affiliateUrl:'https://example.com/?a=b',targets:[{accountId:'1234567890',hostname:'produto.example.com',platform:'gurumedia'}]}),/servidor do Hub precisa ser reiniciado/);
});

test('envia o enquadramento aprovado até a preparação e exige servidor compatível', async () => {
  const requests=[];
  const framing={values:{desktopX:53,desktopY:33,desktopZoom:125,mobileX:42,mobileY:70,mobileZoom:150},imageIdentity:'a'.repeat(64)};
  const target={accountId:'1234567890',hpanelDomain:'example.com',hostname:'produto.example.com',platform:'gurumedia'};
  const adapters=makeAgentAdapters({confirm:()=>true,queue:()=>({}),fetchImpl:async(url,options)=>{
    requests.push(JSON.parse(options.body));
    return {ok:true,json:async()=>url.endsWith('preflight')?{ready:true,fingerprint:'hash',framingChecked:true}:{ready:true,pages:[]}};
  }});
  const plan=await adapters.preflight({product:'Produto',sourceDirectory:'C:/base',targets:[target],framing});
  await adapters.materialize({plan,registrations:[{accountId:'1234567890',hostname:'produto.example.com',productKey:plan.payload.targets[0].productKey}]});
  assert.deepEqual(requests[0].framing,framing);
  assert.deepEqual(requests[1].framing,framing);
  const old=makeAgentAdapters({confirm:()=>true,queue:()=>({}),fetchImpl:async()=>({ok:true,json:async()=>({ready:true})})});
  await assert.rejects(old.preflight({product:'Produto',sourceDirectory:'C:/base',targets:[target],framing}),/Reinicie o Hub/);
});
