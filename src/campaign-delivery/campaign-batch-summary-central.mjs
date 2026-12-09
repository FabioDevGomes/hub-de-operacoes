const PREFIX = 'hub:campaign-delivery-batch:v1:';
const ID_PATTERN = /^[A-Za-z0-9_-]{1,120}$/;
const CAMPAIGN_ID_PATTERN = /^[1-9]\d{0,19}$/;
const STEP_VALUES = new Set(['pending', 'confirmed', 'complete', 'not_applicable']);
const STEP_KEYS = Object.freeze(['presence', 'images', 'sitelinks', 'targeting', 'exclusions']);
const SUMMARY_KEYS = new Set(['schemaVersion', 'deliveryId', 'batchId', 'campaigns', 'steps', 'updatedAt']);
const CAMPAIGN_KEYS = new Set(['managerCustomerId', 'customerId', 'campaignId']);

const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const isId = value => typeof value === 'string' && ID_PATTERN.test(value);
const hasOnlyKeys = (value, keys) => Object.keys(value).every(key => keys.has(key));

export function validateCampaignBatchSummary(value) {
  if (!isRecord(value) || value.schemaVersion !== 1
      || !hasOnlyKeys(value, SUMMARY_KEYS) || Object.keys(value).length !== SUMMARY_KEYS.size
      || !isId(value.deliveryId) || !isId(value.batchId)
      || !Array.isArray(value.campaigns) || !value.campaigns.length
      || !isRecord(value.steps) || !Number.isFinite(Date.parse(value.updatedAt || ''))) {
    throw new Error('Resumo do lote inválido.');
  }
  const keys = new Set();
  for (const campaign of value.campaigns) {
    if (!isRecord(campaign) || !hasOnlyKeys(campaign, CAMPAIGN_KEYS)
        || !Object.hasOwn(campaign, 'customerId') || !Object.hasOwn(campaign, 'campaignId')) {
      throw new Error('Identidade de campanha inválida.');
    }
    const manager = campaign.managerCustomerId ?? '';
    const customer = campaign.customerId;
    const id = campaign.campaignId;
    if (typeof manager !== 'string' || typeof customer !== 'string' || typeof id !== 'string'
        || !/^\d{10}$/.test(customer) || (manager && !/^\d{10}$/.test(manager))
        || !CAMPAIGN_ID_PATTERN.test(id) || keys.has(customer + ':' + id)) {
      throw new Error('Identidade de campanha inválida ou duplicada.');
    }
    keys.add(customer + ':' + id);
  }
  if (Object.keys(value.steps).length !== STEP_KEYS.length
      || STEP_KEYS.some(key => !STEP_VALUES.has(value.steps[key]))) {
    throw new Error('Estados das etapas inválidos.');
  }
  return structuredClone(value);
}

const validateSummary = validateCampaignBatchSummary;

function validateRead(result, deliveryId) {
  const row = result?.results?.[0];
  if (!Number.isSafeInteger(result?.revision) || result.results?.length !== 1
      || row?.revision !== result.revision || !['present', 'absent'].includes(row?.state)) {
    throw new Error('Leitura do resumo do lote não confirmada.');
  }
  if (row.state === 'absent') return {deliveryId, revision: result.revision, raw: null, summary: null};
  if (typeof row.value !== 'string') throw new Error('Resumo do lote armazenado inválido.');
  const summary = validateSummary(JSON.parse(row.value));
  if (summary.deliveryId !== deliveryId) throw new Error('O resumo pertence a outra entrega.');
  return {deliveryId, revision: result.revision, raw: row.value, summary};
}

// Uses the Hub's existing transactional key/value store backed by its SQLite database.
export function createCampaignBatchSummaryClient({request}) {
  if (typeof request !== 'function') throw new TypeError('Serviço central indisponível.');

  async function read(deliveryId) {
    if (!isId(deliveryId)) throw new Error('Identificador de entrega inválido.');
    const result = await request('/transaction/read', {
      operations: [{type: 'local_get', input: {key: PREFIX + deliveryId}}],
    });
    return validateRead(result, deliveryId);
  }

  async function save(summaryInput, previous) {
    const summary = validateSummary(summaryInput);
    if (!previous || previous.deliveryId !== summary.deliveryId
        || !Number.isSafeInteger(previous.revision)
        || (previous.raw !== null && typeof previous.raw !== 'string')) {
      throw new Error('Leitura anterior do resumo indisponível.');
    }
    if (previous.raw !== null) {
      const old = validateSummary(JSON.parse(previous.raw));
      if (old.deliveryId !== summary.deliveryId || old.batchId !== summary.batchId) {
        throw new Error('O lote existente não pode ser substituído por outro.');
      }
      const nextCampaigns = new Set(summary.campaigns.map(campaign => campaign.customerId + ':' + campaign.campaignId));
      if (old.campaigns.some(campaign => !nextCampaigns.has(campaign.customerId + ':' + campaign.campaignId))) {
        throw new Error('A gravação não pode remover IDs de campanhas já vinculados.');
      }
    }
    const key = PREFIX + summary.deliveryId;
    const value = JSON.stringify(summary);
    const result = await request('/transaction', {
      expectedRevision: previous.revision,
      operations: [{
        type: 'local_put',
        input: {
          key,
          value,
          expectedState: previous.raw === null ? 'absent' : 'present',
          ...(previous.raw === null ? {} : {expectedValue: previous.raw}),
        },
      }],
    });
    if (!Number.isSafeInteger(result?.revision) || result.results?.length !== 1
        || result.results[0]?.revision !== result.revision) {
      throw new Error('Gravação do resumo do lote não confirmada.');
    }
    return {deliveryId: summary.deliveryId, revision: result.revision, raw: value, summary};
  }

  async function confirmStep(deliveryId, batchId, step) {
    if (!isId(deliveryId) || !isId(batchId) || !STEP_KEYS.includes(step)) throw new Error('Etapa ou vínculo inválido.');
    const previous = await read(deliveryId);
    if (!previous.summary || previous.summary.batchId !== batchId) throw new Error('O resumo não corresponde à entrega selecionada.');
    if (previous.summary.steps[step] === 'confirmed' || previous.summary.steps[step] === 'complete') return previous;
    return save({...previous.summary, steps:{...previous.summary.steps, [step]:'confirmed'}, updatedAt:new Date().toISOString()}, previous);
  }

  return {read, save, confirmStep};
}
