import { CampaignAnalysisDomain } from './campaign-analysis-domain.mjs?v=3';
import { projectOperationalBase } from './operational-base.mjs';
import { getSalesReconciliation } from './sales-reconciliation-domain.mjs?v=4';
import { getBillingAudit } from './billing-audit-domain.mjs';
import { pauseCoordinationState, recoverInterruptedPause } from './pause-recovery.mjs?v=3';
import { queryPauseDiagnostics } from './pause-diagnostics-query.mjs';
import { getStorageInventory } from './storage-inventory.mjs';
import { diagnoseCampaignPreviews, simulatePreviewRetention } from './preview-retention.mjs';
import { buildPauseStatus } from './pause-status.mjs';
import { diagnoseZeroImpressionPauseRule } from './zero-impressions-rule-diagnostic.mjs?v=2';
import { diagnoseReferenceCompetitorPauseRule } from './reference-competitor-rule-diagnostic.mjs';
import { readTrackingDomainList } from '../tracking/tracking-domain-list-storage.mjs?v=8';
import { queryTracks } from './tracks-query.mjs';

const HUB_ORIGIN = 'http://127.0.0.1:8765';
const DATABASE_NAME = 'painel-campanhas';
const HEALTH_URL = '/api/presell/health';
const POLL_URL = '/api/mcp/bridge/poll';
const RESPOND_URL = '/api/mcp/bridge/respond';
const bridgeId = globalThis.crypto?.randomUUID?.();
const MAX_RETRY_DELAY_MS = 60_000;

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function readBaseSnapshot() {
  if (!globalThis.indexedDB?.databases) throw new Error('Este navegador não oferece inventário de IndexedDB para a leitura segura.');
  const databases = await indexedDB.databases();
  if (!databases.some(item => item.name === DATABASE_NAME)) throw new Error('A base local do Hub não está disponível nesta origem.');
  const { base } = await CampaignBaseReader.read({ openDatabase: openExistingDatabaseReadOnly });
  if (!base || !Array.isArray(base.campanhas) || !Array.isArray(base.diario)) throw new Error('A base local não contém o Diário de campanha esperado.');
  const sourceMode = globalThis.GoogleAdsSourcePreference?.read?.() || 'api';
  return projectOperationalBase(base, globalThis.CampaignDatabase, sourceMode);
}

function openExistingDatabaseReadOnly() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME);
    request.onupgradeneeded = () => {
      request.transaction.abort();
      reject(new Error('A base do Hub mudou durante a consulta; tente novamente.'));
    };
    request.onsuccess = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains('bases')) {
        database.close();
        reject(new Error('A base local do Hub não contém a store operacional esperada.'));
        return;
      }
      resolve(database);
    };
    request.onerror = () => reject(new Error('Não foi possível abrir a base local sem alteração de schema.'));
  });
}

function executeReadOnlyQuery(base, request) {
  if (request?.tool === 'find_campaigns') return CampaignAnalysisDomain.searchCampaigns(base, request.arguments || {});
  if (request?.tool === 'list_campaigns_by_period') return CampaignAnalysisDomain.listCampaignsByPeriod(base, request.arguments || {});
  if (request?.tool === 'get_campaign_daily_history') return CampaignAnalysisDomain.getCampaignDailyHistory(base, request.arguments || {});
  throw new Error('Ferramenta de consulta não reconhecida.');
}

async function readExistingStores(name, stores) {
  if (!(await indexedDB.databases()).some(item=>item.name===name)) return null;
  const db=await new Promise((resolve,reject)=>{const request=indexedDB.open(name);request.onupgradeneeded=()=>{request.transaction.abort();reject(new Error('Banco indisponível sem atualização.'))};request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error)});
  try {
    if(stores.some(store=>!db.objectStoreNames.contains(store)))return null;
    return await new Promise((resolve,reject)=>{const tx=db.transaction(stores,'readonly'),result={};for(const store of stores){const request=tx.objectStore(store).getAll();request.onsuccess=()=>{result[store]=request.result};request.onerror=()=>reject(request.error)}tx.oncomplete=()=>resolve(result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||new Error('Leitura cancelada.'))});
  } finally {db.close()}
}

async function readSalesSources() {
  const [billingResult,trackingResult]=await Promise.allSettled([readExistingStores(DATABASE_NAME,['billing_sales']),readExistingStores('hub-tracking-gurumedia-sales',['report_snapshots','campaign_attributions'])]);
  const billing=billingResult.status==='fulfilled'?billingResult.value:null,tracking=trackingResult.status==='fulfilled'?trackingResult.value:null;
  const snapshot=tracking?.report_snapshots?.find(item=>item?.key==='latest_report')||null;
  const attributions=new Map((tracking?.campaign_attributions||[]).filter(item=>item?.saleKey&&item?.campaignAttribution).map(item=>[String(item.saleKey).toLowerCase(),item.campaignAttribution]));
  return {billing:{available:Boolean(billing),rows:billing?.billing_sales||[]},tracking:{available:Boolean(tracking),snapshot,attributions,historicalAttributions:tracking?.campaign_attributions||[]}};
}

async function respond(request, result, error = null) {
  await fetch(RESPOND_URL, {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ bridge_id: bridgeId, request_id: request.request_id, result, error }),
  });
}

async function archivePauseRecovery(entry) {
  const db=await new Promise((resolve,reject)=>{const req=indexedDB.open('hub-pause-recovery-archive-v1',1);req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains('entries'))req.result.createObjectStore('entries',{keyPath:'evaluationId'})};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)});
  try {
    const existing=await new Promise((resolve,reject)=>{const req=db.transaction('entries','readonly').objectStore('entries').get(entry.evaluationId);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)});
    if(existing){if(existing.outcome!==entry.outcome||JSON.stringify(existing.previous)!==JSON.stringify(entry.previous))throw new Error('O arquivo existente difere da avaliação atual.');return}
    await new Promise((resolve,reject)=>{const tx=db.transaction('entries','readwrite');tx.objectStore('entries').add(entry);tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||new Error('Arquivo da avaliação não foi salvo.'))});
    const saved=await new Promise((resolve,reject)=>{const tx=db.transaction('entries','readonly'),req=tx.objectStore('entries').get(entry.evaluationId);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)});
    if(JSON.stringify(saved)!==JSON.stringify(entry))throw new Error('Não foi possível confirmar o arquivo da avaliação.');
  } finally {db.close()}
}

async function serviceRequest(request) {
  try {
    if (request?.tool === 'diagnosticar_previas_campanhas' || request?.tool === 'simular_retencao_previas_campanhas') {
      const fn = request.tool === 'diagnosticar_previas_campanhas' ? diagnoseCampaignPreviews : simulatePreviewRetention;
      await respond(request, fn(localStorage, request.arguments));
      return;
    }
    if (request?.tool === 'recover_interrupted_pause') {
      await respond(request, await recoverInterruptedPause({storage:localStorage, locks:navigator.locks, archive:archivePauseRecovery}, request.arguments));
      return;
    }
    if (request?.tool === 'diagnose_zero_impression_pause_rule') {
      const base = await readBaseSnapshot();
      if (typeof globalThis.CampaignActionInventory?.build !== 'function' || !globalThis.OverviewDomain) throw new Error('O diagnóstico local do status de campanha não está carregado nesta aba do Hub.');
      const actions = globalThis.CampaignActionInventory.build(base, globalThis.OverviewDomain);
      const referenceDate = new Intl.DateTimeFormat('sv-SE', {timeZone:'America/Sao_Paulo'}).format(new Date());
      await respond(request, diagnoseZeroImpressionPauseRule({base, actions, storage:localStorage, referenceDate, ...(request.arguments || {})}));
      return;
    }
    if (request?.tool === 'diagnose_reference_competitor_pause_rule') {
      const base = await readBaseSnapshot();
      const getProductName = globalThis.TestedProductsDomain?.testedProductName;
      await respond(request, diagnoseReferenceCompetitorPauseRule({base, storage:localStorage, getProductName, ...(request.arguments || {})}));
      return;
    }
    if (request?.tool === 'get_auto_pause_diagnostics') {
      if(request.arguments?.mode==='storage_inventory'){
        const {mode,...args}=request.arguments;
        await respond(request,await getStorageInventory(localStorage,()=>navigator.storage?.estimate?.(),args));
        return;
      }
      const statusMode=request.arguments?.mode==='pause_status';
      const args=statusMode?{}:(request.arguments || {}), now=Date.now(), events=[], errors=[];
      if(statusMode&&Object.keys(request.arguments).some(k=>k!=='mode'))throw new Error('Parâmetros de estado inválidos.');
      let indexedAvailable=false, localAvailable=false;
      try { const result=await readExistingStores('hub-auto-pause-diagnostics-v1',['events']); indexedAvailable=!!result; events.push(...(result?.events||[])); } catch { errors.push('IndexedDB indisponível'); }
      try { for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i);if(!key?.startsWith('hub:auto-pause-diagnostics:events:v1:'))continue;const items=JSON.parse(localStorage.getItem(key)||'[]');if(Array.isArray(items))events.push(...items)} localAvailable=true; } catch { errors.push('localStorage indisponível ou inválido'); }
      if(statusMode){let coordination=null,storage=null;try{coordination=pauseCoordinationState(localStorage)}catch{errors.push('Coordenação indisponível')}try{storage=await getStorageInventory(localStorage,null,{limit:1})}catch{errors.push('Espaço indisponível')}await respond(request,buildPauseStatus({events,coordination,storage,now,sources:{indexedDb:indexedAvailable,localStorage:localAvailable,errors}}));return;}
      const result=queryPauseDiagnostics(events,args,now);
      await respond(request,{format:'hub-auto-pause-timing-v1',createdAt:new Date(now).toISOString(),retentionHours:48,...result,sources:{indexedDb:indexedAvailable,localStorage:localAvailable,errors},coordination:pauseCoordinationState(localStorage),limitations:['Eventos apenas dos últimos 48 horas disponíveis localmente; eventos mantidos só na memória de outras abas podem estar ausentes.','Eventos antigos podem não ter identificador de avaliação. Ausência de evento não comprova ausência de solicitação.','Registros locais não confirmam o estado atual no Google Ads.']});
      return;
    }
    const base = await readBaseSnapshot();
    if(request?.tool==='list_gurumedia_tracks'){
      await respond(request,queryTracks(readTrackingDomainList(),base,request.arguments||{}));
    } else if(request?.tool==='get_billing_audit'){
      const data=await readExistingStores(DATABASE_NAME,['billing_sales','billing_audit']);
      await respond(request,getBillingAudit({base,sales:data?.billing_sales||null,audit:data?.billing_audit||null},request.arguments||{}));
    } else if(request?.tool==='get_sales_reconciliation'){
      const sources=await readSalesSources(),actions=globalThis.CampaignActionInventory?.build?.(base,globalThis.OverviewDomain)||new Map();
      await respond(request,getSalesReconciliation({base,...sources,actions},request.arguments||{}));
    } else await respond(request, executeReadOnlyQuery(base, request));
  } catch (error) {
    await respond(request, null, String(error?.message || 'Falha na consulta somente leitura.').slice(0, 400));
  }
}

async function poll() {
  let retryDelay = 1500;
  while (true) {
    try {
      const response = await fetch(POLL_URL, {
        method: 'POST', credentials: 'same-origin', cache: 'no-store',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ bridge_id: bridgeId, bridge_version: 10 }),
      });
      if (response.status === 204) {
        retryDelay = 1500;
        await sleep(retryDelay);
        continue;
      }
      if (!response.ok) {
        if (response.status >= 400 && response.status < 500 && response.status !== 429) {
          console.warn(`[Hub MCP] Polling encerrado após resposta HTTP ${response.status}; esta versão do servidor não oferece a ponte MCP.`);
          return;
        }
        await sleep(retryDelay);
        retryDelay = Math.min(retryDelay * 2, MAX_RETRY_DELAY_MS);
        continue;
      }
      retryDelay = 1500;
      const payload = await response.json();
      if (payload.request) await serviceRequest(payload.request);
    } catch {
      await sleep(retryDelay);
      retryDelay = Math.min(retryDelay * 2, MAX_RETRY_DELAY_MS);
    }
  }
}

async function startBridgeIfSupported() {
  if (location.origin !== HUB_ORIGIN || !bridgeId || !globalThis.CampaignBaseReader) return;
  try {
    const response = await fetch(HEALTH_URL, { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' } });
    if (!response.ok) return;
    const health = await response.json();
    if (health?.mcpBridgeApi === true) void poll();
  } catch {
    // Health checks are a single read; an unavailable bridge must not create a retry loop.
  }
}

void startBridgeIfSupported();
