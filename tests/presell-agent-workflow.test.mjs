import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareAgentWorkflow } from '../src/copy-ficha/presell-agent-workflow.mjs';

const input = { product: 'Produto', deliveryId: 'entrega-1', affiliateUrl: 'https://affiliate.example/offer', sourceDirectory: 'C:/produtos/produto/base', targets: [
  { accountId: '1234567890', hostname: 'produto.example.com', platform: 'gurumedia' },
] };
function fixture() {
  const calls = [];
  return { calls, adapters: {
    preflight: async () => (calls.push('preflight'), { ready: true }),
    prepareTracking: async () => (calls.push('track-plan'), { targets: [{}], commit: async () => (calls.push('track-commit'), [{ hostname: 'produto.example.com' }]) }),
    confirm: async () => (calls.push('confirm'), true),
    materialize: async () => (calls.push('pages'), [{ ready: true, accountId: '1234567890' }]),
    queue: async () => (calls.push('queue'), { id: 'job' }),
  } };
}
test('só registra Tracks e prepara páginas depois da confirmação', async () => {
  const { calls, adapters } = fixture();
  const result = await prepareAgentWorkflow(input, adapters);
  assert.equal(result.job.id, 'job');
  assert.deepEqual(calls, ['preflight', 'track-plan', 'confirm', 'track-commit', 'pages', 'queue']);
});
test('cancelamento não altera Tracks nem arquivos', async () => {
  const { calls, adapters } = fixture();
  adapters.confirm = async () => (calls.push('confirm'), false);
  assert.deepEqual(await prepareAgentWorkflow(input, adapters), { cancelled: true });
  assert.deepEqual(calls, ['preflight', 'track-plan', 'confirm']);
});
test('falha de preparação informa Tracks confirmadas e não cria tarefa', async () => {
  const { calls, adapters } = fixture();
  adapters.materialize = async () => { calls.push('pages'); throw new Error('falha'); };
  await assert.rejects(prepareAgentWorkflow(input, adapters), error => error.completedTracks.length === 1);
  assert.equal(calls.includes('queue'), false);
});
test('contas duplicadas são recusadas antes de qualquer operação', async () => {
  const { calls, adapters } = fixture();
  await assert.rejects(prepareAgentWorkflow({ ...input, targets: [...input.targets, input.targets[0]] }, adapters));
  assert.deepEqual(calls, []);
});

test('envia à análise o mesmo enquadramento aprovado', async () => {
  const { adapters }=fixture();
  const framing={values:{desktopX:53},imageIdentity:'a'.repeat(64)};
  adapters.preflight=async payload=>{assert.deepEqual(payload.framing,framing);return {ready:true}};
  await prepareAgentWorkflow({...input,framing},adapters);
});

test('requisitos ausentes impedem operações antes da preparação', async () => {
  for (const field of ['product', 'deliveryId', 'affiliateUrl', 'sourceDirectory']) {
    const { calls, adapters } = fixture();
    await assert.rejects(prepareAgentWorkflow({ ...input, [field]: '  ' }, adapters));
    assert.deepEqual(calls, [], field);
  }
});
