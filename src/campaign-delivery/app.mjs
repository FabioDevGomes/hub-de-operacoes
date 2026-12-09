import { organicEntryAvailable } from './organico-domain.mjs';
import { CAMPAIGN_DELIVERY_STORAGE_KEY, getCampaignDelivery, listCampaignDeliveries, markCampaignDeliveryOpened, selectCampaignDeliveryPresellType, updateCampaignDeliveryAssetStudioRoute, removeCurationDelivery } from './delivery-store.mjs?v=23';
import { canRemoveCurationDelivery } from './delivery-removal-domain.mjs?v=2';
import {formatCommissionUsd,isCommissionUsd} from './commission-domain.mjs?v=2';
import { deliveryProgress, DELIVERY_SHARED_STEPS, audienceStepsNotApplicable, campaignDeliverySettingsVerified } from './progress-domain.mjs?v=14';
import { loadGoogleAdsCampaignBatches } from '../google-ads/google-ads-campaign-batches-storage.mjs?v=10';
import { loadGoogleAdsCampaignDrafts } from '../google-ads/google-ads-campaign-drafts-storage.mjs?v=1';
import { readCpaExpansion, cpaExpansionBlocksSharedSteps } from '../google-ads/google-ads-cpa-expansion-store.mjs?v=2';
import { createCentralDeliveryClient } from './central-delivery-client.mjs';
import { deliveryPickerStatus } from './delivery-picker-status.mjs?v=1';
import { deliveryOverview } from './overview-domain.mjs';
import { mountDeliveryLifecycle } from './lifecycle-view.mjs';
import { mountDeliveryPerformance } from './performance-view.mjs';
import {watchLocalBatchChanges} from './local-batch-watch.mjs';
import {campaignSetSignature} from './progress-domain.mjs?v=13';
import {completionPending} from './completion-domain.mjs?v=3';

const $ = selector => document.querySelector(selector);
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[char]));
const labels = { curadoria:'Curadoria', assets:'Asset Studio', presell:'Pré-sell', campaign:'Criação de campanha' };
const query = new URLSearchParams(location.search);
let deliveries = [];
let active = null;
let central = null, centralRevision = null, centralProgress = null, centralCampaigns = null;
let centralProgressById = new Map();
const lifecycle = mountDeliveryLifecycle(document.querySelector('.delivery-lifecycle'), {afterSave: async () => { if (central && active) await refreshCentral(active.id); }});
const performanceView = mountDeliveryPerformance(document.querySelector('.delivery-performance'));
const visibleDeliveries = rows => rows.filter(record => !record.removedAtUtc);
function withoutAssetRequirement(p) {
  if (!p) return p;
  return {...p,complete:Boolean(!p.ambiguous && !p.expansionBlocked && p.curadoria && p.presell && p.campaign && p.shared && Object.values(p.shared).every(Boolean))};
}
async function refreshCentral(id = active?.id || query.get('delivery_id') || '') {
  centralRevision = null; centralProgress = null; centralCampaigns = null;
  centralProgressById = new Map();
  
  const snapshot = await central.list();
  deliveries = visibleDeliveries(snapshot.deliveries);
  active = deliveries.find(item => item.id === id) || (!id ? deliveries[0] : null) || null;
  await Promise.all(deliveries.map(async record => {
    try {
      const input = await central.readProgressInputs(record.id, snapshot.revision);
      const progress = withoutAssetRequirement(deliveryProgress({delivery:record,jobs:input.jobs,batchSummary:input.summary}));
      centralProgressById.set(record.id, progress);
    } catch { centralProgressById.set(record.id, null); }
  }));
  if (active) {
    centralProgress = centralProgressById.get(active.id) || null;
    centralCampaigns = centralProgress?.batch?.campaigns || null;
  }
  centralRevision = snapshot.revision;
  render();
  $('#deliveryMessage').textContent = id && !active ? 'Entrega central não encontrada.' : '';
}
async function updateCentral(operation, args) {
  if (centralRevision === null || !active) throw new Error('Entrega central indisponível.');
  const id = active.id;
  await central.update(centralRevision, operation, args);
  await refreshCentral(id);
}

function platformCode(delivery) {
  return String(delivery?.platformCode || 'CB').trim().toUpperCase() === 'GM' ? 'GM' : 'CB';
}

function platformName(delivery) {
  return platformCode(delivery) === 'GM' ? 'Guru Media' : 'ClickBank';
}

function listMarkup(title, values) {
  const terms = Array.isArray(values) ? values : [];
  return `<div class="data-block"><h3>${escape(title)} · ${terms.length}</h3>${terms.length ? `<ul class="term-list">${terms.map(value => `<li>${escape(value)}</li>`).join('')}</ul>` : '<p>Nenhum termo salvo para esta oferta.</p>'}</div>`;
}

function assetStudioMarkup(work, bypassed = false) {
  const labels = { draft:'Rascunho local', processing:'Envio em andamento', completed:'Assets gerados', completed_with_warnings:'Concluído com avisos', failed:'Envio com falha', interrupted:'Envio interrompido' };
  const heading = bypassed ? 'Asset Studio · etapa dispensada' : `Asset Studio · ${labels[work?.status] || labels.draft}`;
  const bypassNote = bypassed ? '<p>Fluxo de página local existente selecionado. Esta entrega não exige gerar ou confirmar assets no Asset Studio.</p>' : '';
  if (!work) return `<div class="data-block"><h3>${heading}</h3>${bypassNote || '<p>Ainda não há rascunho ou confirmações salvos para esta entrega.</p>'}</div>`;
  const updated = Number.isFinite(Date.parse(work.updatedAtUtc)) ? ` · atualizado em ${new Date(work.updatedAtUtc).toLocaleString('pt-BR')}` : '';
  const images = Array.isArray(work.selectedProductImages) ? work.selectedProductImages : [];
  const imageSummary = images.length
    ? `<p>Imagens escolhidas: ${images.map(image => escape(image.fileName || image.alt || 'Imagem de produto') + (image.width && image.height ? ` · ${image.width} × ${image.height}` : '')).join('; ')}.</p>`
    : '<p>Nenhuma imagem de produto selecionada.</p>';
  const results = [
    ...(Array.isArray(work.results) ? work.results : []).map(row => ({ ...row, group: 'Envio de assets' })),
    ...(Array.isArray(work.productImageResults) ? work.productImageResults : []).map(row => ({ ...row, group: 'Imagem do produto' }))
  ].slice(-100);
  const resultMarkup = results.length
    ? `<ul class="asset-work-results">${results.map(row => `<li class="${['ok','error','warning'].includes(row.status) ? `is-${row.status}` : ''}"><span>${escape(row.group)}:</span> ${escape(row.text)}</li>`).join('')}</ul>`
    : '<p>Nenhuma confirmação de arquivo registrada.</p>';
  return `<div class="data-block"><h3>${escape(heading)}</h3>${bypassNote}<p>Produto: ${escape(work.productName || 'não informado')}${updated}.</p>${imageSummary}${work.productImageStatus ? `<p>${escape(work.productImageStatus)}</p>` : ''}${resultMarkup}</div>`;
}

function setStageStatus(node, state, message) {
  node.classList.remove('is-complete', 'is-pending', 'is-warning', 'is-error');
  node.classList.add(state);
  node.textContent = message;
}

function stageUrl(stage, presellType = 'popup') {
  const id = encodeURIComponent(active.id);
  if (stage === 'curadoria') {
    if (platformCode(active) === 'GM') return `/curadoria/top-performance/?offerId=${encodeURIComponent(active.offerKey)}&delivery_id=${encodeURIComponent(active.id)}`;
    return active.offerKey
      ? `/curadoria/clickbank-top-offers/?offerKey=${encodeURIComponent(active.offerKey)}`
      : '/curadoria/clickbank-top-offers/';
  }
  if (stage === 'assets') return `/asset-studio/?campaign_delivery_id=${id}`;
  if (stage === 'presell') return `/?view=copy&campaign_delivery_id=${id}&presell_type=${encodeURIComponent(presellType)}`;
  return `/?view=google-ads-create&campaign_delivery_id=${id}`;
}

function currentProgress(delivery) {
  if (central) return centralProgressById.get(delivery?.id) || null;
  try {
    const jobs = JSON.parse(localStorage.getItem('hub:presell-deploy-jobs:v1') || '[]');
    if (!Array.isArray(jobs)) throw new Error('Páginas inválidas');
    const batches = loadGoogleAdsCampaignBatches().batches;
    const drafts = loadGoogleAdsCampaignDrafts().drafts;
    let progress = deliveryProgress({ delivery, jobs, batches, drafts });
    let expansionBlocked = false;
    if (progress.batch) {
      try { expansionBlocked = cpaExpansionBlocksSharedSteps(readCpaExpansion(progress.batch.id)); }
      catch { expansionBlocked = true; }
    }
    progress = deliveryProgress({ delivery, jobs, batches, drafts, expansionBlocked });
    return { ...progress, expansionBlocked,
      hasLinkedDraft:drafts.some(draft=>draft?.values?.__hub_campaign_delivery_source?.deliveryId===delivery.id),
      hasLinkedJob:jobs.some(job=>job?.campaignDeliveryId===delivery.id) };
  } catch { return null; }
}

function render() {
  lifecycle.show(active?.id || null, Boolean(central));
  const picker = $('#deliveryPicker');
  const removalProgress = currentProgress(active);
  const canRemove = canRemoveCurationDelivery(active, removalProgress);
  $('#removeDelivery').disabled = !canRemove;
  $('#removeDeliveryHelp').classList.remove('error');
  $('#removeDeliveryHelp').textContent = canRemove ? 'Disponível para entregas sem etapas posteriores concluídas.' : 'Disponível somente quando nenhuma etapa posterior à Curadoria estiver concluída.';
  const existingLocalPageCheckbox = $('#deliveryExistingLocalPage');
  if (existingLocalPageCheckbox) {
    existingLocalPageCheckbox.checked = active?.assetStudioRoute?.mode === 'existing_local_page';
    existingLocalPageCheckbox.disabled = !active;
  }
  picker.replaceChildren();
  if (!deliveries.length) {
    const option = new Option('Nenhuma entrega salva', '');
    picker.add(option);
    picker.disabled = true;
    $('#deliveryOfferTitle').textContent = 'Nenhuma entrega selecionada';
    $('#deliveryMeta').textContent = 'Inicie uma entrega pela ficha de uma oferta na Curadoria.';
    $('#deliveryData').replaceChildren();
    $('#organicEntry').hidden = true;
    $('#organicLink').hidden = true;
    $('#organicLink').removeAttribute('href');
    $('#deliveryOverview').replaceChildren();
    document.querySelectorAll('[data-completion-section]').forEach(section => section.classList.remove('is-complete'));
    performanceView.show(null, null, null);
    document.querySelectorAll('[data-stage-link]').forEach(link => { link.classList.remove('is-complete'); link.removeAttribute('href'); link.setAttribute('aria-disabled', 'true'); });
    document.querySelectorAll('[data-stage-status]').forEach(node => { node.textContent = 'Aguardando uma oferta.'; });
    $('#manualPresenceConfirmations').hidden = true;
    return;
  }
  picker.disabled = false;
  deliveries.forEach(record => {
    const duplicate = deliveries.filter(item => platformCode(item) === platformCode(record) && (platformCode(record) === 'GM' ? item.offerKey === record.offerKey : String(item.productName || '').trim().toLocaleLowerCase('pt-BR') === String(record.productName || '').trim().toLocaleLowerCase('pt-BR'))).length > 1;
    const status = deliveryPickerStatus(currentProgress(record), duplicate);
    picker.add(new Option(`${record.productName} · ${platformCode(record)} · oferta #${record.offerKey || 'não informado'} · ${record.geoTargetingMode === 'WORLD_US' ? 'Mundo + US' : record.geoTargetingMode === 'WORLD' ? 'Mundo' : (record.countries || []).join(', ') || 'destino não informado'} · ${new Date(record.createdAt).toLocaleString('pt-BR')} (${status})`, record.id));
  });
  picker.value = active?.id || deliveries[0].id;
  if (!active) active = deliveries[0];
  const curadoriaBackLink = document.querySelector('[data-curadoria-back-link]');
  if (curadoriaBackLink) curadoriaBackLink.href = !active ? '/curadoria/' : platformCode(active) === 'GM' ? '/curadoria/top-performance/' : '/curadoria/clickbank-top-offers/';
  $('#deliveryOfferTitle').textContent = active.offerName;
  $('#deliveryMeta').textContent = `${active.productName}${active.seller ? ` · ${active.seller}` : ''} · criada em ${new Date(active.createdAt).toLocaleString('pt-BR')}`;
  const commissionNode = $('#deliveryCommission');
  if (commissionNode) commissionNode.textContent = active.commissionCurrency === 'USD' && isCommissionUsd(active.commissionAmountUsd)
    ? `Comissão ${platformName(active)} recebida da Curadoria: ${formatCommissionUsd(active.commissionAmountUsd)}.`
    : `Esta entrega antiga não tem comissão ${platformName(active)} registrada.`;
  let affiliateHref = '';
  try {
    const parsed = new URL(active.affiliateUrl);
    if (['http:', 'https:'].includes(parsed.protocol)) affiliateHref = parsed.href;
  } catch {}
  const affiliate = affiliateHref
    ? `<a href="${escape(affiliateHref)}" target="_blank" rel="noopener noreferrer">${escape(active.affiliateUrl)}</a>`
    : '<span>Link de afiliado ainda não salvo na Curadoria.</span>';
  const progress = currentProgress(active);
  const presencePanel=$('#manualPresenceConfirmations');
  const presencePending=Boolean(central&&progress?.batchSummary&&progress.batchSummary.steps.presence==='pending');
  presencePanel.hidden=!presencePending;
  presencePanel.innerHTML=presencePending
    ? `<strong>Confirme a presença manualmente</strong><p>Confira no Google Ads se a segmentação positiva está como “Presença: pessoas que estão ou frequentam regularmente os locais segmentados” para todas as ${progress.batch.campaigns.length} campanhas. A confirmação registra sua conferência no Hub; não consulta nem altera o Google Ads.</p><button type="button" class="button" data-confirm-manual-presence data-batch-id="${escape(progress.batch.id)}">Confirmo que conferi todas</button>`
    : '';
  performanceView.show(active.id, progress, centralCampaigns);
  const duplicateDeliveries = deliveries.filter(record => platformCode(record) === platformCode(active) && (platformCode(active) === 'GM' ? record.offerKey === active.offerKey : String(record.productName || '').trim().toLocaleLowerCase('pt-BR') === String(active.productName || '').trim().toLocaleLowerCase('pt-BR'))).length > 1;
  $('#deliveryOverview').innerHTML = deliveryOverview(progress, duplicateDeliveries).map((item, index) => `<div class="overview-item${index === 0 && progress?.complete && !progress.ambiguous && !duplicateDeliveries ? ' is-complete' : ''}"><span>${escape(item.label)}</span><strong>${escape(item.value)}</strong><small>${escape(item.detail)}</small></div>`).join('');
  const organicLink = $('#organicLink');
  organicLink.hidden = !organicEntryAvailable(progress, duplicateDeliveries);
  $('#organicEntry').hidden = organicLink.hidden;
  if (organicLink.hidden) organicLink.removeAttribute('href');
  else organicLink.href = 'organico.html?delivery_id=' + encodeURIComponent(active.id);
  const campaignStageComplete = Boolean(progress && !progress.ambiguous && !duplicateDeliveries && progress.curadoria && progress.presell && progress.campaign && Object.values(progress.shared).every(Boolean) && progress.complete);
  const completedSections = {curadoria: Boolean(progress?.curadoria), presell: Boolean(progress?.presell), campaign: campaignStageComplete, resources: Boolean(progress && !progress.ambiguous && !duplicateDeliveries && progress.batch?.campaigns?.length && progress.shared?.images && progress.shared?.sitelinks)};
  document.querySelectorAll('[data-completion-section]').forEach(section => section.classList.toggle('is-complete', Boolean(completedSections[section.dataset.completionSection])));
  const summary = !progress ? 'Não foi possível conferir os registros da base central.' : progress.ambiguous ? 'Mais de um lote vinculado: selecione e confira o lote na criação de campanhas.' : progress.complete && !duplicateDeliveries ? 'Entrega concluída: todas as etapas estão confirmadas.' : campaignStageComplete ? 'Campanhas e etapas compartilhadas confirmadas.' : 'Entrega em andamento: há etapas pendentes ou que precisam de conferência.';
  const details = progress ? ['Curadoria: ' + (progress.curadoria ? 'confirmada' : 'pendente'), 'Presença: ' + (progress.presence ? 'confirmada' : 'pendente'), ...Object.entries(DELIVERY_SHARED_STEPS).map(([key, label]) => {
    if (progress.batch?.compactSummary ? progress.batchSummary?.steps[key] === 'not_applicable' : (key === 'targeting' || key === 'exclusions') && audienceStepsNotApplicable(progress.batch)) return escape(label) + ': não aplicável';
    const confirmed = progress.shared[key];
    const sitelinksHint = key === 'sitelinks' && !confirmed
      ? progress.batch?.campaigns?.length
        ? ' · aplicar a todas as ' + progress.batch.campaigns.length + ' campanhas'
        : ' · aplicar depois de salvar as campanhas'
      : '';
    return escape(label) + ': ' + (confirmed ? 'confirmada' : 'pendente' + sitelinksHint);
  })].join(' · ') : '';
  const destinationSummary = active.geoTargetingMode === 'WORLD_US'
    ? 'Mundo + Estados Unidos — campanhas separadas por destino.'
    : active.geoTargetingMode === 'WORLD'
    ? 'Mundo — todas as regiões, sem país específico.'
    : (active.countries || []).join(', ') || 'Nenhum país salvo.';
  const imageSearchTermMarkup = String(active.imageSearchTerm || '').trim()
    ? `<div class="data-block"><h3>Termo de pesquisa no Google Imagens</h3><p>${escape(active.imageSearchTerm)}</p></div>`
    : '';
  $('#deliveryData').innerHTML = `<div class="data-block"><h3>Andamento da entrega</h3><p>${escape(summary)}</p><p>${details}</p>${duplicateDeliveries ? '<p>Há mais de uma entrega para este produto. Confira a seleção; os registros foram preservados.</p>' : ''}</div><div class="data-block"><h3>Link de afiliado</h3><p>${affiliate}</p><p class="muted">Este link não é a URL final da Pre-Sell.</p></div><div class="data-block"><h3>Destino geográfico na Curadoria</h3><p>${escape(destinationSummary)}</p></div>${imageSearchTermMarkup}${listMarkup('Palavras-chave positivas', active.positiveKeywords)}${listMarkup('Palavras-chave negativas', active.negativeKeywords)}`;
  document.querySelectorAll('[data-stage-link]').forEach(link => {
    const stage = link.dataset.stageLink;
    const completed = Boolean(progress && (stage === 'campaign'
      ? campaignStageComplete
      : progress[stage]));
    const selectedPresellType = active.presellType || (progress?.presell ? 'popup' : '');
    const isSelectedPresell = stage === 'presell' && link.dataset.presellType === selectedPresellType;
    if (stage === 'presell') {
      link.textContent = `${isSelectedPresell ? 'Continuar' : 'Criar'} Pré-sell ${link.dataset.presellType === 'robusta' ? 'robusta' : 'pop-up'}`;
    }
    link.classList.toggle('is-complete', completed && (stage !== 'presell' || link.dataset.presellType === (active.presellType || 'popup')));
    link.href = stageUrl(stage, link.dataset.presellType);
    link.removeAttribute('aria-disabled');
  });
  document.querySelectorAll('[data-stage-status]').forEach(node => {
    const stage = node.dataset.stageStatus;
    if (!progress) { setStageStatus(node, 'is-warning', 'Andamento indisponível; atualize a leitura da base central.'); return; }
    if (stage === 'curadoria') {
      setStageStatus(node, progress.curadoria ? 'is-complete' : 'is-pending', progress.curadoria
        ? `Oferta ${platformName(active)} vinculada · destino geográfico: ${active.geoTargetingMode === 'WORLD_US' ? 'Mundo + Estados Unidos' : active.geoTargetingMode === 'WORLD' ? 'Mundo (todas as regiões)' : (active.countries || []).join(', ')}.`
        : `Pendência: conferir a oferta ${platformName(active)} e o destino geográfico na Curadoria.`);
      return;
    }
    if (stage === 'assets') {
      const workStatus = active.assetStudioWork?.status;
      const state = progress.assets ? 'is-complete'
        : ['failed', 'interrupted', 'completed_with_warnings'].includes(workStatus) ? 'is-warning' : 'is-pending';
      const message = progress.assetsBypassed ? 'Fluxo de página local existente selecionado; etapa Asset Studio dispensada.'
        : progress.assets ? 'Assets confirmados.'
        : workStatus === 'completed_with_warnings' ? 'Assets gerados com avisos; confira e resolva no Asset Studio.'
          : workStatus === 'failed' || workStatus === 'interrupted' ? 'Envio de assets com falha ou interrupção; confira no Asset Studio.'
            : 'Pendência: conclua o rascunho e confirme os assets no Asset Studio.';
      setStageStatus(node, state, message);
      return;
    }
    if (stage === 'presell') {
      setStageStatus(node, progress.presell ? 'is-complete' : 'is-pending', progress.presell
        ? `${active.presellType === 'robusta' ? 'Pré-sell robusta' : 'Pré-sell pop-up'}: ${progress.pages} conta(s) com página publicada ou validada.`
        : 'Pendência: publicar ou validar as páginas vinculadas a todas as contas do lote.');
      return;
    }
    const pendingShared = Object.entries(DELIVERY_SHARED_STEPS).filter(([key]) => !progress.shared[key]);
    const metasPendentes=new Set([...(progress.batch?.campaigns||[]),...(centralCampaigns||[])].filter(c=>c.goalVerification?.noStandardGoals===false).map(c=>String(c.customerId)+':'+String(c.campaignId)));
    if (central && !progress.batchSummary) {
      setStageStatus(node, 'is-pending', 'Resumo do lote ainda não encontrado. Conclua a criação das campanhas vinculadas a esta entrega.');
    } else if (progress.ambiguous) {
      setStageStatus(node, 'is-warning', 'Mais de um lote vinculado; selecione o lote correto na criação de campanhas.');
    } else if (duplicateDeliveries) {
      setStageStatus(node, 'is-warning', 'Há mais de uma entrega para este produto; confira a seleção antes de concluir.');
    } else if (metasPendentes.size) {
      setStageStatus(node, 'is-error', 'Atenção: '+metasPendentes.size+' campanha(s) ativa(s) com meta pendente. Ajuste no Google Ads e confirme manualmente na criação de campanha.');
    } else if (progress.expansionBlocked) {
      setStageStatus(node, 'is-pending', 'Pendência: concluir e reabrir a ampliação antes de confirmar as etapas compartilhadas.');
    } else if (progress.batch && progress.batch.campaigns.length === 0) {
      setStageStatus(node, 'is-pending', 'Pendência: criar as campanhas e salvar seus IDs neste lote.');
    } else if (progress.batch?.compactSummary && !progress.presence) {
      setStageStatus(node, 'is-pending', 'Campanhas registradas; confirme manualmente a presença para todas as campanhas.');
    } else if (progress.batch && !progress.campaignSettings) {
      const pending = (progress.batch.campaigns || []).filter(campaign => !campaignDeliverySettingsVerified(campaign));
      const names = pending.map(campaign => {
        const missing = [];
        if (campaign.goalVerification?.noStandardGoals === false) missing.push('meta pendente');
        if (campaign.positiveGeoTargetType !== 'PRESENCE' && campaign.deliverySettingsResult?.presenceVerified !== true) missing.push('presença sem confirmação');
        if (!campaign.customConversionGoalName || !campaign.conversionActionName) missing.push('dados da meta ausentes');
        if (campaign.source !== 'created' || campaign.verified !== true) missing.push('criação sem confirmação reconhecida');
        return (campaign.campaignName || 'Campanha sem nome') + (missing.length ? ' (' + missing.join(', ') + ')' : ' (confirmação incompleta)');
      });
      setStageStatus(node, 'is-pending', names.length
        ? 'Pendência: o Hub não encontrou confirmação completa de presença e meta para: ' + names.join('; ') + '. Confira os registros na tela de criação.'
        : 'Pendência: o Hub não encontrou confirmação completa de presença e meta no lote. Confira os registros na tela de criação.');
    } else if (progress.campaign && pendingShared.length) {
      const names = pendingShared.map(([, label]) => label);
      const message = names.length === 1 && pendingShared[0][0] === 'sitelinks'
        ? 'Campanhas no lote; pendência: aplicar sitelinks a todas as ' + progress.batch.campaigns.length + ' campanhas.'
        : 'Campanhas no lote; etapas compartilhadas pendentes: ' + names.join(', ') + '.';
      setStageStatus(node, 'is-pending', message);
    } else if (!progress.campaign && centralCampaigns?.length) {
      setStageStatus(node, 'is-warning', `${centralCampaigns.length} campanha(s) registradas na base central; confira as etapas compartilhadas na criação de campanha.`);
    } else if (!progress.campaign) {
      setStageStatus(node, 'is-pending', 'Pendência: criar e salvar as campanhas em um lote.');
    } else {
      const remaining = [
        !progress.curadoria ? 'Curadoria' : '',
        !progress.presell ? 'Ficha e Pre-Sell' : '',
      ].filter(Boolean);
      if (remaining.length) setStageStatus(node, 'is-pending', 'Campanhas e etapas compartilhadas confirmadas; ainda falta concluir: ' + remaining.join(', ') + '.');
      else if (!progress.complete) setStageStatus(node, 'is-pending', 'Pendências para concluir: ' + completionPending(progress).join(', ') + '.');
      else setStageStatus(node, 'is-complete', 'Entrega das campanhas concluída automaticamente no Hub.');
    }
  });
}

$('#deliveryPicker').addEventListener('change', async event => {
  if (central) { try { await refreshCentral(event.target.value); } catch (error) { $('#deliveryMessage').textContent = error.message; } }
  else active = getCampaignDelivery(event.target.value);
  render();
  history.replaceState(null, '', `?delivery_id=${encodeURIComponent(active?.id || '')}`);
});

$('#manualPresenceConfirmations').addEventListener('click', async event => {
  const button=event.target.closest('[data-confirm-manual-presence]');
  if(!button||!active||!central)return;
  const id=active.id;
  button.disabled=true;
  const message=$('#deliveryMessage');
  try {
    await central.batchSummary.confirmStep(id,button.dataset.batchId,'presence');
    await refreshCentral(id);
    message.classList.remove('error');
    message.textContent='Presença confirmada manualmente para o lote. A conclusão continua dependendo das demais etapas aplicáveis.';
  } catch(error) {
    message.classList.add('error');
    message.textContent=error?.message||'Não foi possível registrar a confirmação manual.';
    button.disabled=false;
  }
});

$('#removeDelivery').addEventListener('click', async () => {
  if (!active) return;
  const id = active.id;
  if (!await HubDialogs.confirm('Excluir a entrega “' + active.offerName + '” da lista? Os dados da oferta na Curadoria serão preservados.')) return;
  try {
    if (central) {
      await refreshCentral(id);
      if (!centralProgressById.get(id) || !canRemoveCurationDelivery(active, currentProgress(active))) throw new Error('Não foi possível confirmar que não há etapas posteriores concluídas.');
      await central.update(centralRevision, 'removeCuration', [id]);
      await refreshCentral('');
    } else {
      const record = getCampaignDelivery(id);
      removeCurationDelivery(id, currentProgress(record));
      deliveries = visibleDeliveries(listCampaignDeliveries());
      active = deliveries[0] || null;
      render();
    }
    history.replaceState(null, '', active ? `?delivery_id=${encodeURIComponent(active.id)}` : location.pathname);
    $('#deliveryMessage').textContent = 'Entrega removida da lista; dados da Curadoria preservados.';
    $('#deliveryMessage').classList.remove('error');
  } catch (error) {
    $('#deliveryMessage').textContent = error?.message || 'Não foi possível excluir a entrega.';
    $('#deliveryMessage').classList.add('error');
    $('#removeDeliveryHelp').textContent = 'Não foi possível excluir: ' + (error?.message || 'tente novamente.');
    $('#removeDeliveryHelp').classList.add('error');
  }
});

watchLocalBatchChanges(window,{isCentral:()=>Boolean(central),refresh:async()=>{if(active)await refreshCentral(active.id);},onError:error=>{const message=$('#deliveryMessage');message.textContent='Não foi possível atualizar a entrega após alteração do lote: '+(error?.message||'erro de leitura');message.classList.add('error');}});

window.addEventListener('storage', event => {
  if (central) return;
  if (event.key !== CAMPAIGN_DELIVERY_STORAGE_KEY && event.key !== 'hub.google-ads.campaign-creation.batches:v1'
      && event.key !== 'hub:presell-deploy-jobs:v1' && !String(event.key || '').startsWith('hub:google-ads:cpa-expansion:v1:')) return;
  const activeId = active?.id || query.get('delivery_id') || '';
  deliveries = visibleDeliveries(listCampaignDeliveries());
  active = getCampaignDelivery(activeId) || deliveries[0] || null;
  render();
});

document.querySelectorAll('[data-stage-link]').forEach(link => link.addEventListener('click', async event => {
  if (!active) { event.preventDefault(); return; }
  const stage = link.dataset.stageLink;
  if (central) {
    event.preventDefault();
    const destination = link.href;
    try { if(stage === 'presell') await updateCentral('selectPresellType', [active.id, link.dataset.presellType]); await updateCentral('markOpened', [active.id, stage]); location.assign(destination); }
    catch (error) { $('#deliveryMessage').textContent = error.message; $('#deliveryMessage').classList.add('error'); }
    return;
  }
  try {
    if(stage === 'presell') active = selectCampaignDeliveryPresellType(active.id, link.dataset.presellType);
    active = markCampaignDeliveryOpened(active.id, stage) || active;
    deliveries = visibleDeliveries(listCampaignDeliveries());
    render();
  } catch {
    event.preventDefault();
    $('#deliveryMessage').textContent = 'Não foi possível salvar o acesso à etapa no armazenamento local.';
    $('#deliveryMessage').classList.add('error');
  }
}));

try {
  const healthResponse = await fetch('/api/presell/health', { cache: 'no-store' });
  if (!healthResponse.ok) throw new Error('Não foi possível identificar o modo do Hub.');
  const health = await healthResponse.json();
  if (health.centralWriteProxy === true) {
    central = createCentralDeliveryClient();
    const note = document.querySelector('.delivery-local-note');
    if (note) note.textContent = '● Base central · Entregas compartilhadas';
    const label = document.querySelector('.delivery-picker-label');
    if (label?.firstChild?.nodeType === Node.TEXT_NODE) label.firstChild.textContent = 'Entregas na base central';
    await refreshCentral();
  }
  else { deliveries = visibleDeliveries(listCampaignDeliveries()); active = deliveries.find(item=>item.id===query.get('delivery_id')) || deliveries[0] || null; render(); }
} catch (error) {
  deliveries = []; active = null; render();
  $('#deliveryMessage').textContent = error.message || 'Não foi possível carregar as entregas.';
  $('#deliveryMessage').classList.add('error');
}
