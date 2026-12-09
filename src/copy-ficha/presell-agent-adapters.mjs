import { normalizeTrackingDomainInput, normalizeTrackingProductKey } from '../tracking/tracking-domain-admin.mjs?v=11';
import { buildTrackingProductLabel, normalizeTrackingAccountId } from './copy-ficha-tracking-domain.mjs?v=1';
import { preparePresellTrackingBatch } from './copy-ficha-tracking-service.mjs?v=4';

async function post(fetchImpl, path, payload) {
  const response = await fetchImpl(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || 'O servidor local recusou a operação.');
  return body;
}

export function makeAgentAdapters({ fetchImpl = fetch, prepareTracking = preparePresellTrackingBatch, confirm, queue }) {
  return {
    async preflight({ product, deliveryId, sourceDirectory, affiliateUrl, targets, framing, presellType }) {
      const payload = { deliveryId, ...(presellType ? {presellType} : {}), sourceDirectory, affiliateUrl: String(affiliateUrl || ''), ...(framing ? {framing} : {}), targets: targets.map(target => {
        const accountId = normalizeTrackingAccountId(target.accountId);
        return { accountId, accountName: target.accountName, hpanelDomain: target.hpanelDomain,
          hostname: normalizeTrackingDomainInput(target.hostname), platform: target.platform,
          productKey: normalizeTrackingProductKey(buildTrackingProductLabel(product, accountId)) };
      }) };
      const result = await post(fetchImpl, '/api/presell/agent-preflight', payload);
      if (payload.affiliateUrl && result.affiliateLinkChecked !== true) throw new Error('O servidor do Hub precisa ser reiniciado para validar o link de afiliado antes de continuar.');
      if (payload.framing && result.framingChecked !== true) throw new Error('Reinicie o Hub para ativar a preparação com enquadramento salvo.');
      return { ...result, payload };
    },
    prepareTracking,
    confirm,
    async materialize({ plan, registrations }) {
      for (const expected of plan.payload.targets) {
        const found = registrations.filter(item => item.accountId === expected.accountId && item.hostname === expected.hostname && item.productKey === expected.productKey);
        if (found.length !== 1) throw new Error('A Track confirmada não corresponde à conta, ao domínio e ao produto analisados.');
      }
      const result = await post(fetchImpl, '/api/presell/agent-prepare', { ...plan.payload, fingerprint: plan.fingerprint, confirmed: true });
      if (result.ready !== true) {
        const error = new Error(result.error || 'Falha ao preparar as páginas.');
        error.pages = Array.isArray(result.pages) ? result.pages : [];
        throw error;
      }
      return result.pages;
    },
    queue,
  };
}
