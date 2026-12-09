import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAgentBrief } from '../src/copy-ficha/presell-agent-brief.mjs';
test('reúne a entrega e as contas sem alterar o link de afiliado', () => {
  const link='https://example.com/path?sub1=abc&sub5=xyz';
  const brief=buildAgentBrief({product:'Produto',deliveryId:'entrega',country:'US',platform:'gurumedia',affiliateUrl:link,managerName:'MCC',accounts:[{accountId:'1234567890',name:'Conta',domain:'site.example',url:''}]});
  assert.ok(brief.includes(link));
  assert.match(brief,/1234567890.*URL da pré-sell: pendente/);
});
test('marca dados ausentes como pendentes e recusa URL de afiliado insegura', () => {
  assert.match(buildAgentBrief({product:'Produto',deliveryId:'entrega'}),/Nenhuma; seleção pendente/);
  assert.throws(()=>buildAgentBrief({product:'Produto',deliveryId:'entrega',affiliateUrl:'javascript:alert(1)'}));
});
