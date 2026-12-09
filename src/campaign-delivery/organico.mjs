import {mountStorefrontPublish} from './organic-storefront-publish-ui.mjs?v=3';
import {mountStorefrontHostingerCheck} from './organic-storefront-hostinger-ui.mjs?v=1';
import {mountOrganicModalCopy} from './organic-modal-copy-ui.mjs?v=3';
import {mountStorefrontIdentity} from './organico-identity.mjs?v=1';
import {mountOrganicUploadReconciliation} from './organico-upload-reconcile.mjs?v=3';
import {mountOrganicUploadHistory} from './organico-upload-history.mjs?v=1';
import {mountOrganicUploadPlan} from './organico-upload-plan.mjs?v=5';
import {mountOrganicDestinationCheck} from './organico-destination-check.mjs?v=1';
import {mountOrganicSiteConfirmation} from './organico-site-confirmation.mjs?v=1';
import {listCampaignDeliveries} from './delivery-store.mjs?v=23';
import {createCentralDeliveryClient} from './central-delivery-client.mjs';
import {resolveOrganicDelivery, inspectRobustBaseReference, inspectPresellType} from './organico-domain.mjs';
import {mountOrganicCardPreview} from './organico-card.mjs?v=3';
import {mountOrganicDraft} from './organico-draft.mjs?v=2';
import {mountHostingerDestinations} from './organico-hostinger.mjs?v=2';
import {mountStorefrontDomain} from './organico-config.mjs?v=2';
import {mountStorefrontPreview} from './organico-storefront.mjs?v=5';
import {mountStorefrontPreparation} from './organico-preparation.mjs?v=1';
import {mountStorefrontPage,mountStorefrontCandidate,mountStorefrontCandidateRecovery} from './organico-page.mjs?v=6';
import {mountStorefrontRecovery} from './organico-recovery.mjs?v=3';
import {mountOrganicDestinations} from './organico-destinations.mjs?v=5';
import {mountOrganicAddress} from './organico-address.mjs?v=3';
import {mountOrganicRobustCopy} from './organico-robust-copy.mjs?v=3';
import {mountOrganicCopyInspection} from './organico-copy-inspection.mjs?v=2';
import {mountOrganicMetadata} from './organico-metadata.mjs?v=6';
import {mountOrganicReview} from './organico-review.mjs?v=2';
const normalizeLegacyModal = row => row && (row.presellType === undefined || row.presellType === null || row.presellType === '') ? {...row, presellType:'popup'} : row;
const normalizeDeliveries = rows => Array.isArray(rows) ? rows.map(normalizeLegacyModal) : rows;
const id = new URLSearchParams(location.search).get('delivery_id') || '';
const title = document.querySelector('#product'), message = document.querySelector('#message'), back = document.querySelector('#returnDelivery');
if (id) back.href = '/campaign-delivery/?delivery_id=' + encodeURIComponent(id);
try {
  const response = await fetch('/api/presell/health', {cache:'no-store'});
  if (!response.ok) throw new Error('Não foi possível identificar a base do Hub.');
  const health = await response.json();
  const deliveries = health.centralWriteProxy === true ? (await createCentralDeliveryClient().list()).deliveries : listCampaignDeliveries();
  const originalDelivery = resolveOrganicDelivery(id, deliveries);
  const delivery = normalizeLegacyModal(originalDelivery);
  if (!delivery) { title.textContent = 'Entrega não encontrada'; message.textContent = 'Volte à entrega de campanha e selecione a oferta desejada.'; }
  else {
    title.textContent = delivery.productName;
    const type = inspectPresellType(originalDelivery);
    mountOrganicCardPreview(document, delivery, type.state==='legacy'?'modal':type.state);
    mountOrganicDraft(document, id, delivery.productName);
    mountStorefrontIdentity(document);
    mountStorefrontPreparation(document, {
      listDeliveries: async () => { const response=await fetch('/api/presell/health',{cache:'no-store'});if(!response.ok)throw Error('Hub indisponível');const state=await response.json();if(state.centralWriteProxy===true)return normalizeDeliveries((await createCentralDeliveryClient().list()).deliveries);const raw=localStorage.getItem('hub:campaign-delivery:records:v1');if(raw===null)return [];const records=JSON.parse(raw);if(!Array.isArray(records))throw Error('Entregas inválidas');return normalizeDeliveries(records); },
      readDraft: async deliveryId => { const response=await fetch('/api/organic/draft/read',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({deliveryId})});if(!response.ok)throw Error('Rascunho indisponível');return response.json(); },
      readDomain: async () => { const response=await fetch('/api/organic/storefront/read',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});if(!response.ok)throw Error('Domínio indisponível');return response.json(); },
      storage: {getItem: key => localStorage.getItem(key)}
    });
    const candidateDeps={
      listDeliveries: async () => {const h=await fetch('/api/presell/health',{cache:'no-store'});if(!h.ok)throw Error('Hub indisponível');const state=await h.json();if(state.centralWriteProxy===true)return normalizeDeliveries((await createCentralDeliveryClient().list()).deliveries);const rows=JSON.parse(localStorage.getItem('hub:campaign-delivery:records:v1')||'[]');if(!Array.isArray(rows))throw Error('Entregas inválidas');return normalizeDeliveries(rows)},
      readDraft: async deliveryId=>{const r=await fetch('/api/organic/draft/read',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({deliveryId})});if(!r.ok)throw Error('Rascunho indisponível');return r.json()},
      readDomain: async()=>{const r=await fetch('/api/organic/storefront/read',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});if(!r.ok)throw Error('Domínio indisponível');return r.json()},
      createCandidate: async payload=>{const r=await fetch('/api/organic/storefront/candidate/create',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});const data=await r.json();if(!r.ok)throw Error(data.error||'Não foi possível preparar a homepage.');return data}
    };mountStorefrontCandidate(document,candidateDeps);
    const candidateRecoveryDeps = {...candidateDeps,
      readAddress: async deliveryId=>{const r=await fetch('/api/organic/address/read',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({deliveryId})});if(!r.ok)throw Error('Endereço indisponível');return r.json()},
      readIdentity: async()=>{const r=await fetch('/api/organic/storefront/identity/read',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});if(!r.ok)throw Error('Identidade indisponível');return r.json()},
      latestCandidate: async()=>{const r=await fetch('/api/organic/storefront/candidate/latest',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});if(!r.ok)throw Error('Homepage indisponível');return r.json()}
    };
    mountStorefrontCandidateRecovery(document,candidateRecoveryDeps);
    mountStorefrontHostingerCheck(document,{...candidateRecoveryDeps,checkHostinger:async()=>{const r=await fetch('/api/organic/storefront/hostinger-check',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});if(!r.ok)throw Error('Hostinger indisponível');return r.json()}});
    const storefrontPost=async(path,payload)=>{const r=await fetch(path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});if(!r.ok)throw Error('Operação indisponível');return r.json()};
    mountStorefrontPublish(document,{...candidateRecoveryDeps,prepare:version=>storefrontPost('/api/organic/storefront/upload-plan',{version}),publish:version=>storefrontPost('/api/organic/storefront/publish',{version,operationId:crypto.randomUUID().replaceAll('-',''),confirmed:true}),history:()=>storefrontPost('/api/organic/storefront/upload-history',{})});
    mountStorefrontPage(document, {
      listDeliveries: async () => {const response=await fetch('/api/presell/health',{cache:'no-store'});if(!response.ok)throw Error('Hub indisponível');const state=await response.json();if(state.centralWriteProxy===true)return normalizeDeliveries((await createCentralDeliveryClient().list()).deliveries);const raw=localStorage.getItem('hub:campaign-delivery:records:v1');if(raw===null)return [];const records=JSON.parse(raw);if(!Array.isArray(records))throw Error('Entregas inválidas');return normalizeDeliveries(records);},
      readDraft: async deliveryId => {const r=await fetch('/api/organic/draft/read',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({deliveryId})});if(!r.ok)throw Error('Rascunho indisponível');return r.json()},
      readDomain: async () => {const r=await fetch('/api/organic/storefront/read',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});if(!r.ok)throw Error('Domínio indisponível');return r.json()},
      createPreview: async payload => {const r=await fetch('/api/organic/storefront/preview/create',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});const data=await r.json();if(!r.ok)throw Error(data.error||'Não foi possível gerar a prévia.');return data}
    });
    mountStorefrontRecovery(document, {
      readDomain: async () => {const r=await fetch('/api/organic/storefront/read',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});if(!r.ok)throw Error('Domínio indisponível');return r.json()},
      readAddress: async deliveryId => {const r=await fetch('/api/organic/address/read',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({deliveryId})});if(!r.ok)throw Error('Endereço indisponível');return r.json()},
      readIdentity: async () => {const r=await fetch('/api/organic/storefront/identity/read',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});if(!r.ok)throw Error('Configuração indisponível');return r.json()},
      listDeliveries: async () => {const response=await fetch('/api/presell/health',{cache:'no-store'});if(!response.ok)throw Error('Hub indisponível');const state=await response.json();if(state.centralWriteProxy===true)return normalizeDeliveries((await createCentralDeliveryClient().list()).deliveries);const raw=localStorage.getItem('hub:campaign-delivery:records:v1');if(raw===null)return [];const records=JSON.parse(raw);if(!Array.isArray(records))throw Error('Entregas inválidas');return normalizeDeliveries(records);},
      readDraft: async deliveryId => {const r=await fetch('/api/organic/draft/read',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({deliveryId})});if(!r.ok)throw Error('Rascunho indisponível');return r.json()},
      latestPreview: async () => {const r=await fetch('/api/organic/storefront/preview/latest',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});if(!r.ok)throw Error('Prévia indisponível');return r.json()}
    });
    mountOrganicDestinations(document, {
      readDomain: async () => {const r=await fetch('/api/organic/storefront/read',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});if(!r.ok)throw Error('Domínio indisponível');return r.json()},
      readAddress: async deliveryId => {const r=await fetch('/api/organic/address/read',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({deliveryId})});if(!r.ok)throw Error('Endereço indisponível');return r.json()},
      listDeliveries: async () => {const r=await fetch('/api/presell/health',{cache:'no-store'});if(!r.ok)throw Error('Hub indisponível');const health=await r.json();if(health.centralWriteProxy===true)return normalizeDeliveries((await createCentralDeliveryClient().list()).deliveries);const raw=localStorage.getItem('hub:campaign-delivery:records:v1');if(raw===null)return [];const records=JSON.parse(raw);if(!Array.isArray(records))throw Error('Entregas inválidas');return normalizeDeliveries(records);},
      readDraft: async deliveryId => {const r=await fetch('/api/organic/draft/read',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({deliveryId})});if(!r.ok)throw Error('Rascunho indisponível');return r.json()},
      storage:{getItem:key=>localStorage.getItem(key)}
    });
    mountOrganicAddress(document, delivery, {
      listDeliveries: async () => {const r=await fetch('/api/presell/health',{cache:'no-store'});if(!r.ok)throw Error('Hub indisponível');const health=await r.json();if(health.centralWriteProxy===true)return normalizeDeliveries((await createCentralDeliveryClient().list()).deliveries);const raw=localStorage.getItem('hub:campaign-delivery:records:v1');if(raw===null)return [];const rows=JSON.parse(raw);if(!Array.isArray(rows))throw Error('Entregas inválidas');return normalizeDeliveries(rows);},
      readDomain: async () => {const r=await fetch('/api/organic/storefront/read',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});if(!r.ok)throw Error('Domínio indisponível');return r.json()},
      readAddress: async deliveryId => {const r=await fetch('/api/organic/address/read',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({deliveryId})});if(!r.ok)throw Error('Endereço indisponível');return r.json()},
      saveAddress: async payload => {const r=await fetch('/api/organic/address/save',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});if(!r.ok)throw Error('Não foi possível salvar o endereço planejado.');return r.json()}
    });
    mountOrganicModalCopy(document, delivery, {
      storage:localStorage,
      listDeliveries: async () => {const h=await fetch('/api/presell/health',{cache:'no-store'});if(!h.ok)throw Error('Hub indisponível');const state=await h.json();if(state.centralWriteProxy===true)return normalizeDeliveries((await createCentralDeliveryClient().list()).deliveries);const rows=JSON.parse(localStorage.getItem('hub:campaign-delivery:records:v1')||'[]');if(!Array.isArray(rows))throw Error('Entregas inválidas');return normalizeDeliveries(rows)},
      readDomain: async () => {const r=await fetch('/api/organic/storefront/read',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});if(!r.ok)throw Error('Domínio indisponível');return r.json()},
      readAddress: async deliveryId => {const r=await fetch('/api/organic/address/read',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({deliveryId})});if(!r.ok)throw Error('Endereço indisponível');return r.json()},
      createCopy: async payload => {const r=await fetch('/api/organic/modal/copy',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});const data=await r.json();if(!r.ok)throw Error(data.error||'Cópia indisponível.');return data}
    });
    mountOrganicRobustCopy(document, delivery, {
      listDeliveries: async () => {const r=await fetch('/api/presell/health',{cache:'no-store'});if(!r.ok)throw Error('Hub indisponível');const health=await r.json();if(health.centralWriteProxy===true)return normalizeDeliveries((await createCentralDeliveryClient().list()).deliveries);const raw=localStorage.getItem('hub:campaign-delivery:records:v1');if(raw===null)return [];const rows=JSON.parse(raw);if(!Array.isArray(rows))throw Error('Entregas inválidas');return normalizeDeliveries(rows);},
      readDomain: async () => {const r=await fetch('/api/organic/storefront/read',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});if(!r.ok)throw Error('Domínio indisponível');return r.json()},
      readAddress: async deliveryId => {const r=await fetch('/api/organic/address/read',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({deliveryId})});if(!r.ok)throw Error('Endereço indisponível');return r.json()},
      storage:{getItem:key=>localStorage.getItem(key)},
      createCopy: async payload => {const r=await fetch('/api/organic/robust/copy',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});const data=await r.json();if(!r.ok)throw Error(data.error||'Cópia indisponível.');return data}
    });
    mountOrganicCopyInspection(document, delivery, {
      listDeliveries: async () => {const r=await fetch('/api/presell/health',{cache:'no-store'});if(!r.ok)throw Error('Hub indisponível');const health=await r.json();if(health.centralWriteProxy===true)return normalizeDeliveries((await createCentralDeliveryClient().list()).deliveries);const raw=localStorage.getItem('hub:campaign-delivery:records:v1');if(raw===null)return [];const rows=JSON.parse(raw);if(!Array.isArray(rows))throw Error('Entregas inválidas');return normalizeDeliveries(rows);},
      inspect: async payload => {const r=await fetch('/api/organic/robust/inspect',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});const data=await r.json();if(!r.ok)throw Error(data.error||'Não foi possível conferir a cópia.');return data}
    });
    mountOrganicMetadata(document, delivery, {
      listDeliveries: async () => {const r=await fetch('/api/presell/health',{cache:'no-store'});if(!r.ok)throw Error('Hub indisponível');const health=await r.json();if(health.centralWriteProxy===true)return normalizeDeliveries((await createCentralDeliveryClient().list()).deliveries);const raw=localStorage.getItem('hub:campaign-delivery:records:v1');if(raw===null)return [];const rows=JSON.parse(raw);if(!Array.isArray(rows))throw Error('Entregas inválidas');return normalizeDeliveries(rows);},
      read: async payload => {const r=await fetch('/api/organic/metadata/read',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});const data=await r.json();if(!r.ok)throw Error(data.error||'Cópia indisponível.');return data},
      create: async payload => {const r=await fetch('/api/organic/metadata/prepare',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});const data=await r.json();if(!r.ok)throw Error(data.error||'Não foi possível preparar a versão.');return data}
    });
    mountOrganicReview(document, delivery, {
      listDeliveries: async () => {const r=await fetch('/api/presell/health',{cache:'no-store'});if(!r.ok)throw Error('Hub indisponível');const health=await r.json();if(health.centralWriteProxy===true)return normalizeDeliveries((await createCentralDeliveryClient().list()).deliveries);const raw=localStorage.getItem('hub:campaign-delivery:records:v1');if(raw===null)return [];const rows=JSON.parse(raw);if(!Array.isArray(rows))throw Error('Entregas inválidas');return normalizeDeliveries(rows);},
      read: async payload => {const r=await fetch('/api/organic/review/read',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});const data=await r.json();if(!r.ok)throw Error(data.error||'Versão indisponível.');return data},
      render: async payload => {const r=await fetch('/api/organic/review/render',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});const data=await r.json();if(!r.ok)throw Error(data.error||'Prévia indisponível.');return data}
    });
    mountHostingerDestinations(document);
    mountOrganicSiteConfirmation(document);
    mountOrganicDestinationCheck(document,id);
    mountOrganicUploadPlan(document,id);
    mountOrganicUploadHistory(document,id);
    mountOrganicUploadReconciliation(document,id);
    mountStorefrontDomain(document);
    mountStorefrontPreview(document, deliveries, async deliveryId => { const response=await fetch('/api/organic/draft/read',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({deliveryId})}); if(!response.ok) throw Error('Leitura indisponível'); return response.json(); });
    const labels = {modal:'Modal · tipo selecionado na entrega.',robusta:'Robusta · tipo selecionado na entrega.',legacy:'Modal · interpretação de registro antigo sem tipo explícito.',unknown:'Tipo não confirmado · valor registrado não reconhecido.',unavailable:'Tipo não disponível.'};
    const notes = {modal:'Planejado: cartão da vitrine abre a página modal orgânica.',robusta:'Planejado: cartão da vitrine abre a página robusta.',legacy:'O padrão anterior era modal. Escolha a página gerada desta entrega para preparar a cópia orgânica.',unknown:'Confira a Pré-sell da entrega antes de escolher como continuar.',unavailable:'Confira a entrega antes de continuar.'};
    document.querySelector('#presellType').hidden=false;
    document.querySelector('#presellTypeStatus').textContent=labels[type.state];
    document.querySelector('#presellTypePlan').textContent=notes[type.state];
    document.querySelector('#presellTypeEvidence').textContent='Tipo informado pela entrega; não comprova página criada, aprovada, publicada ou indexada.';
    message.textContent = 'Prepare este produto nas etapas abaixo.';
    const section = document.querySelector('#robustBase'); section.hidden = delivery.presellType !== 'robusta';
    const result = inspectRobustBaseReference(id, localStorage);
    const status = document.querySelector('#robustBaseStatus');
    const descriptions = {
      registered: 'Base registrada neste navegador · tentativa '+result.attempt+'. A integridade dos arquivos ainda não foi verificada.',
      missing: 'Nenhuma base robusta registrada neste navegador. Ela pode ter sido aprovada em outro ambiente.',
      invalid: 'O registro da base está inconsistente. Confira a Pré-sell robusta desta entrega.',
      changed: 'A prévia atual difere da base registrada. Confira a Pré-sell robusta antes de continuar.',
      unverified: 'Há uma referência de base neste navegador, mas a versão atual e os arquivos não foram verificados.',
      unavailable: 'Não foi possível consultar o registro local da base.'
    };
    status.textContent = descriptions[result.state];
    const check = document.querySelector('#robustBaseCheck');
    check.hidden = !['registered','changed'].includes(result.state);
    check.onclick = async () => {
      check.disabled=true;
      try {
        const current=inspectRobustBaseReference(id,localStorage);
        if(!['registered','changed'].includes(current.state)) { status.textContent='A referência mudou. Atualize a tela e confira novamente.'; return; }
        const record=JSON.parse(localStorage.getItem('hub:robust-approved-base:v1:'+encodeURIComponent(id)));
        const response=await fetch('/api/agent-tasks/robust-base-check',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({id_tarefa:record.id_tarefa,id_entrega:id,tentativa:record.tentativa,fingerprint:record.fingerprint})});
        const answer=await response.json();
        const now=inspectRobustBaseReference(id,localStorage);
        const after=JSON.parse(localStorage.getItem('hub:robust-approved-base:v1:'+encodeURIComponent(id))||'null');
        if(!['registered','changed'].includes(now.state)||after?.id_tarefa!==record.id_tarefa||after?.tentativa!==record.tentativa||after?.fingerprint!==record.fingerprint){status.textContent='A referência mudou durante a conferência. Atualize a tela.';return;}
        const labels={verified:'Base local íntegra e correspondente à referência nesta conferência. Isso não confirma publicação ou indexação.',changed:'Os arquivos ou a prévia mudaram ou estão ausentes. Confira a Pré-sell robusta.',invalid:'A referência ou identidade da base é inválida. Confira a Pré-sell robusta.',unavailable:'Não foi possível conferir os arquivos neste ambiente.'};
        status.textContent=labels[answer.status] || labels.unavailable;
        if(answer.status==='verified' && answer.newerAttempt===true && Number.isInteger(answer.latestAttempt)) status.textContent+=' Existe uma tentativa posterior ('+answer.latestAttempt+'); ela não foi selecionada como base automaticamente.';
        else if(answer.status==='verified' && answer.latestAttempt==null) status.textContent+=' Não foi possível verificar se existe uma tentativa posterior.';
      } catch {status.textContent='Não foi possível conferir os arquivos neste ambiente.';} finally {check.disabled=false;}
    };
    const link = document.querySelector('#robustBaseLink');
    link.href = '/?view=copy&campaign_delivery_id='+encodeURIComponent(id)+'&presell_type=robusta';
  }
} catch (error) { title.textContent = 'Não foi possível carregar a entrega'; message.textContent = error.message || 'Tente novamente a partir da entrega de campanha.'; }
