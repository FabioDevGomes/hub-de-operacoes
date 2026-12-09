import {secondFoldCss,secondFoldMarkup} from './robust-second-fold.mjs?v=1';
import {robustHeroCss,robustHeroMarkup} from './robust-hero-template.mjs?v=7';
import {hubTestUrl} from '../tracking/presell-test-url.mjs?v=1';
import { mountClaritySettings } from './clarity-settings-view.mjs?v=3';
import { mountAnalyticsSettings } from './analytics-settings-view.mjs?v=1';
import { evaluatePresellTracking, recoverTrackingIdentities } from './presell-tracking-check.mjs?v=2';
import { fetchTrackingClicksReport } from '../tracking/tracking-service.mjs?v=25';
import { readTrackingHubToken } from '../tracking/tracking-token-storage.mjs?v=3';
import { prepareAgentWorkflow } from './presell-agent-workflow.mjs?v=3';
import { makeAgentAdapters } from './presell-agent-adapters.mjs?v=5';
import { queueAgentDeployJob } from './presell-agent-queue.mjs?v=2';
import { listAgentReviews, saveAgentReview, markAgentReviewQueued, addAgentReviewSummary } from './presell-agent-review.mjs?v=5';
import { readAgentSelection, writeAgentSelection } from './presell-agent-selection.mjs';
import { readPresellDeployJobs, confirmDeployAction } from './copy-ficha-deploy.mjs?v=70';
import { buildGoogleAdsPresellCampaignHandoff, readGoogleAdsPresellCampaignHandoffAcknowledgement } from '../google-ads/google-ads-presell-campaign-handoff.mjs?v=6';
import { listPresellDeliveries, presellDeliveryLabel, presellDeliveryUrl, presellCurationUrl } from './presell-delivery-picker.mjs?v=2';
import { orderAgentReviewVersions } from './presell-agent-progress.mjs?v=2';
import { makePresellAgentBackup } from './presell-agent-backup.mjs';
import {presellVersionScope,presellTypeLabel} from './presell-type.mjs';
import {mountRobustHero} from './robust-hero.mjs?v=25';
import { mountFramingEditor } from './presell-frame-editor.mjs?v=23';
import { registerAgentTask } from './hub-agent-tasks-view.mjs?v=2';
import { buildExchangeSnapshot, validateExchangeResult, matchesExchangeSnapshot } from './presell-exchange.mjs?v=27';
import { buildNormalizationRequest, validateNormalizationResult, selectNormalizedPreview } from './presell-normalization.mjs?v=7';
import { buildPresellRequestInstruction, copyPresellRequestInstruction } from './presell-request-instruction.mjs?v=1';
import { normalizeTrackingProductKey } from '../tracking/tracking-domain-admin.mjs?v=11';
import { buildTrackingProductLabel } from './copy-ficha-tracking-domain.mjs?v=1';
import { lerHorariosFdp, registrarHorarioFdp, formatarHorarioFdp, registrarAtencaoFdp, registrarUltimaResponseFdp, lerUltimaResponseFdp } from './fdp-status.mjs?v=2';

async function post(path, value) {
  const imagePath = /^\/api\/presell\/(?:capture(?:\/(?:latest|manual|favicon))?|modal-image\/(?:save|latest)|brand-logo\/(?:save|latest)|faq-reference\/(?:save|latest)|ads-image\/(?:save|latest))$/.test(path);
  if(imagePath && new URLSearchParams(location.search).get('presell_type') === 'robusta') value = {...value,presellType:'robusta'};
  const response = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(value) });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || body.ready === false) throw new Error(body.error || 'Não foi possível concluir a operação local.');
  return body;
}

export function mountAgentView({ root, getContext, onSelectDelivery = async () => {}, getDirectory, getDomain, getStorage, getJobStorage = getStorage, flushJobs = async () => {}, getJobs = () => readPresellDeployJobs(getJobStorage()), openDeploy }) {
  const legacyCards = [...root.children];
  const card = document.createElement('section');
  card.className = 'copy-ficha-card presell-agent-card';
  const versionScope=id=>id?presellVersionScope(id,getContext().presellType):id;
  card.innerHTML = `<header><div><h2>${presellTypeLabel(getContext().presellType)}</h2><p>Dados da oferta, contas e andamento em um só lugar.</p></div><a data-agent-curation class="copy-ficha-btn" hidden>Ir para a curadoria</a></header>
    <div class="copy-ficha-body"><section class="presell-progress" aria-label="Acompanhamento da pré-sell"><h3>Andamento da pré-sell</h3><div data-agent-progress></div><button type="button" class="copy-ficha-btn" data-agent-backup>Baixar backup da pré-sell</button></section><section class="presell-agent-section"><h3>1. Oferta</h3><label for="agent-delivery">Entrega em andamento</label><select id="agent-delivery" class="copy-ficha-select"><option value="">Carregando entregas…</option></select><p data-agent-context class="copy-ficha-note"></p><a data-agent-affiliate-link target="_blank" rel="noopener noreferrer" hidden>Abrir link de afiliado</a><section class="presell-images-block" aria-label="Imagens da oferta"><div class="copy-ficha-actions"><button type="button" class="copy-ficha-btn" data-agent-capture>Capturar imagens da oferta</button></div><p class="copy-ficha-note" data-agent-capture-status role="status" aria-live="polite">Busca recursos da primeira página aberta pelo link de afiliado.</p><div class="presell-images-row"><div data-agent-capture-preview class="presell-capture-preview"></div><div class="presell-modal-image"><strong>Imagem do produto no modal · obrigatória</strong><p class="copy-ficha-note">Copie uma imagem do produto e cole aqui antes de criar a pré-sell.</p><button type="button" class="copy-ficha-btn" data-modal-image-paste>Colar imagem da área de transferência</button><p data-modal-image-status class="copy-ficha-note" role="status">Nenhuma imagem informada.</p><div data-modal-image-preview></div><button type="button" class="copy-ficha-btn" data-modal-original-select>Usar esta imagem na prévia</button></div></div></section><div data-presell-framing></div><dialog data-capture-dialog class="presell-capture-dialog"><form method="dialog"><button class="copy-ficha-btn" aria-label="Fechar imagem ampliada">Fechar</button></form><img data-capture-expanded alt=""></dialog><div class="copy-ficha-field"><label for="agent-platform">Plataforma</label><select id="agent-platform" class="copy-ficha-select"><option value="">Selecione</option><option value="gurumedia">GuruMedia</option><option value="clickbank">ClickBank</option></select></div></section>
    <section class="presell-agent-section"><h3>2. Contas e endereços</h3><div class="copy-ficha-grid">
      <div class="copy-ficha-field"><label for="agent-manager">MCC</label><select id="agent-manager" class="copy-ficha-select"><option value="">Selecione</option></select></div>
      <div class="copy-ficha-field"><label for="agent-subdomain">Prefixo do subdomínio</label><input id="agent-subdomain" class="copy-ficha-input" type="text" maxlength="63" placeholder="Ex.: vl-plus" autocomplete="off"><p class="copy-ficha-note">Escolha o prefixo antes de pedir ao Codex para criar a pré-sell. O campo pode ficar vazio enquanto você prepara a entrega.</p></div>
    </div><p class="copy-ficha-note">Selecione as contas e informe as URLs quando definidas. A seleção fica salva neste navegador.</p><div class="presell-accounts-head" aria-hidden="true"><span>Conta</span><span>URL pública da pré-sell</span></div><div data-agent-accounts></div></section>
    <section class="presell-agent-section"><h3>3. Preparação e revisão</h3><p class="copy-ficha-note">Criação → Revisão → Hospedagem → Campanha</p>
    <details data-preparation-details><summary>Preparação da página e tracking</summary><p class="copy-ficha-note" data-preparation-next role="status"></p><div class="copy-ficha-grid">
      <div class="copy-ficha-field span-2"><label for="agent-source">Pasta da página-base criada pelo Codex</label><input id="agent-source" class="copy-ficha-input" placeholder="C:\\...\\produto\\base"></div>
    </div><div class="copy-ficha-actions"><button type="button" class="copy-ficha-btn" data-agent-analyze>Analisar página e contas</button><button type="button" class="copy-ficha-btn primary" data-agent-prepare>Preparar páginas e tracking</button></div><p class="copy-ficha-note">A análise confere a página e os destinos sem criar arquivos ou Tracks. A preparação cria uma cópia por conta e pode cadastrar Tracks após sua confirmação; não publica as páginas.</p><div data-agent-plan></div></details>
    <div class="presell-resource-grid"><div class="presell-resource-card" data-clarity-settings></div><div class="presell-resource-card" data-preparation-fdp><h3>FDP</h3><div class="copy-ficha-actions"><button type="button" class="copy-ficha-btn" data-exchange-export>Request FDP</button><button type="button" class="copy-ficha-btn" data-exchange-import>Response FDP</button></div><p class="copy-ficha-note" data-fdp-state></p><p class="copy-ficha-note" data-exchange-status role="status">Gere os dados da entrega e receba a versão preparada para revisão.</p></div></div><p class="copy-ficha-note" role="status" aria-live="polite" data-agent-status></p><div data-agent-reviews></div></section></div>`;
  root.prepend(card);
  const handoff = document.createElement('section');
  handoff.className = 'copy-ficha-card copy-ficha-body';
  handoff.setAttribute('aria-label', 'Hospedagem e envio para campanha');
  for (const selector of ['#copyPresellDeployTask', '#copyPresellCampaignHandoff']) {
    const item = root.querySelector(selector);
    if (item) handoff.append(item);
  }
  if (handoff.children.length) root.append(handoff);
  if (legacyCards.length) {
    const legacy = document.createElement('details');
    legacy.className = 'copy-ficha-card copy-ficha-body';
    const summary = document.createElement('summary');
    summary.textContent = 'Ferramentas anteriores';
    legacy.append(summary, ...legacyCards);
    root.append(legacy);
  }
  const find = selector => card.querySelector(selector);
  mountClaritySettings(find('[data-clarity-settings]')); const analyticsHost=document.createElement('div');analyticsHost.setAttribute('data-analytics-settings','');analyticsHost.className='presell-resource-card';find('[data-clarity-settings]').after(analyticsHost);mountAnalyticsSettings(analyticsHost);
  const status = find('[data-agent-status]');
  const manager = find('#agent-manager');
  const deliveryPicker = find('#agent-delivery');
  let directory = { managers: [], accounts: [] };
  let busy = false;
  async function refreshDeliveries() {
    try {
      const deliveries = await listPresellDeliveries({ central: globalThis.__HUB_CENTRAL_LAB_MODE__ === true });
      deliveryPicker.replaceChildren(new Option(deliveries.length ? 'Selecione uma entrega' : 'Nenhuma entrega disponível', ''));
      for (const delivery of deliveries) deliveryPicker.add(new Option(presellDeliveryLabel(delivery), delivery.id));
      const id = getContext().deliveryId;
      const curation=find('[data-agent-curation]'), curationUrl=presellCurationUrl(deliveries.find(delivery=>delivery.id===id));
      curation.hidden=!curationUrl; if(curationUrl)curation.href=curationUrl; else curation.removeAttribute('href');
      if (id && deliveries.some(delivery => delivery.id === id)) deliveryPicker.value = id;
      else if (id) status.textContent = 'A entrega atual não foi encontrada na lista; confira antes de continuar.';
      deliveryPicker.disabled = !deliveries.length;
    } catch (error) { find('[data-agent-curation]').hidden=true; deliveryPicker.replaceChildren(new Option('Entregas indisponíveis', '')); deliveryPicker.disabled = true; status.textContent = error.message; }
  }
  deliveryPicker.onchange = async () => { const id=deliveryPicker.value;if(!id)return;deliveryPicker.disabled=true;try{await onSelectDelivery(id);location.assign(presellDeliveryUrl(id,getContext().presellType))}catch(error){status.textContent='Não foi possível selecionar a Pré-sell: '+error.message;deliveryPicker.value=getContext().deliveryId||'';deliveryPicker.disabled=false} };
  let activeManager = '', activeDelivery = '', selectedReviewId = '', selection = { byManager: {} };
  const heroHost=document.createElement('div');find('[data-presell-framing]').before(heroHost);
  const robustHero=mountRobustHero({host:heroHost,getContext,getStorage});
  const firstFoldFdp=document.createElement('div');firstFoldFdp.className='copy-ficha-actions';firstFoldFdp.innerHTML='<div><button type="button" class="copy-ficha-btn" data-first-request>Request FDP · página completa</button><small data-first-request-time></small></div><div><button type="button" class="copy-ficha-btn" data-first-response>Response FDP · página completa</button><small data-first-response-time></small></div><p role="status" data-first-status></p>';heroHost.querySelector('.robust-hero-editor h3').after(firstFoldFdp);
  const firstSummary=document.createElement('div');firstSummary.className='copy-ficha-note';firstSummary.style.cssText='margin:8px 0 14px;font-size:12px;line-height:1.6;overflow-wrap:anywhere';firstSummary.innerHTML='<div>Produto salvo: <span data-first-product></span></div><div>Link de afiliado: <span data-first-link></span></div><div>Plataforma: <span data-first-platform></span></div><div>Dispositivos: computador, tablet e celular</div><label style="display:block;margin-top:8px">Página adicional de referência (obrigatória) — pode conter ingredientes e outras informações da oferta<input class="copy-ficha-input" type="url" data-first-reference placeholder="https://exemplo.com/pagina-do-produto" style="display:block;width:min(100%,650px);margin-top:4px"></label><label style="display:block;margin-top:8px">Link da DTC (página direta do produtor)<input class="copy-ficha-input" type="url" data-first-dtc placeholder="https://exemplo.com/oferta" style="display:block;width:min(100%,650px);margin-top:4px"></label><div style="margin-top:10px"><strong>Favicon da página</strong><span data-favicon-state role="status" style="display:block">Verificando captura...</span><label><input type="checkbox" data-no-favicon> Esta página não terá favicon</label></div>';firstFoldFdp.after(firstSummary);const affiliateLoadingNote=document.createElement('p');affiliateLoadingNote.className='copy-ficha-note';affiliateLoadingNote.textContent='Revisão: confira o feedback de carregamento dos links de afiliado; as prévias embutidas não executam scripts.';firstSummary.after(affiliateLoadingNote);
  let firstDtcDelivery='';const firstDtcKey=id=>'hub:robust-first-dtc:v1:'+encodeURIComponent(id);const firstDtc=firstSummary.querySelector('[data-first-dtc]');firstDtc.addEventListener('change',()=>{const id=getContext().deliveryId;if(!id)return;try{getStorage().setItem(firstDtcKey(id),firstDtc.value.trim())}catch{firstStatus.textContent='Não foi possível salvar o link da DTC.'}});let firstReferenceDelivery='';const firstReferenceKey=id=>'hub:robust-first-reference:v1:'+encodeURIComponent(id);const firstReference=firstSummary.querySelector('[data-first-reference]');firstReference.addEventListener('change',()=>{const id=getContext().deliveryId;if(!id)return;try{getStorage().setItem(firstReferenceKey(id),firstReference.value.trim())}catch{firstStatus.textContent='Não foi possível salvar a página de referência.'}});
  function renderFirstSummary(){const c=getContext(),platform=find('#agent-platform').value;firstSummary.querySelector('[data-first-product]').textContent=c.product||'Não informado';firstReference.disabled=!c.deliveryId;firstDtc.disabled=!c.deliveryId;if(firstDtcDelivery!==(c.deliveryId||'')){firstDtcDelivery=c.deliveryId||'';try{firstDtc.value=c.deliveryId?getStorage().getItem(firstDtcKey(c.deliveryId))||'':''}catch{firstDtc.value=''}}if(firstReferenceDelivery!==(c.deliveryId||'')){firstReferenceDelivery=c.deliveryId||'';try{firstReference.value=c.deliveryId?getStorage().getItem(firstReferenceKey(c.deliveryId))||'':''}catch{firstReference.value=''}}firstSummary.querySelector('[data-first-link]').textContent=c.affiliateUrl||'Não informado';firstSummary.querySelector('[data-first-platform]').textContent=({gurumedia:'GuruMedia',clickbank:'ClickBank'})[platform]||'Não informada'}
  find('#agent-platform').addEventListener('change',renderFirstSummary);
  const fullPreview=document.createElement('section');fullPreview.className='copy-ficha-card copy-ficha-body';fullPreview.innerHTML='<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap"><h3>Prévia da página completa</h3><div style="display:flex;align-items:center;gap:8px" aria-label="Zoom da página completa"><button type="button" class="copy-ficha-btn" data-zoom-minus aria-label="Diminuir zoom">−</button><output data-zoom-value aria-live="polite">30%</output><button type="button" class="copy-ficha-btn" data-zoom-plus aria-label="Aumentar zoom">+</button></div></div><button type="button" class="copy-ficha-btn" data-refresh-preview>Atualizar prévia</button> <button type="button" class="copy-ficha-btn" data-use-robust-base>Finalizar pré-sell</button><a class="copy-ficha-btn" data-open-page target="_blank" rel="noopener noreferrer" hidden>Abrir página em nova aba</a><p class="copy-ficha-note" data-preview-status>Nenhuma página recebida para esta entrega.</p><p class="copy-ficha-note" data-editors-warning role="status" hidden></p><style>[data-intro-status]:empty,[data-product-status]:empty,[data-ingredients-status]:empty,[data-review-image-status]:empty{display:none}[data-intro-status],[data-product-status],[data-ingredients-status],[data-review-image-status]{margin:4px 0 0}.robust-full-layout{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:start;gap:20px}.robust-full-desktop{grid-column:2;max-width:100%}.robust-full-mobile{grid-column:3;justify-self:start;width:min(180px,100%);max-width:100%;min-width:0}.robust-full-mobile-label{display:block;color:#bad1e8;font-size:12px;margin-bottom:8px}@media(max-width:850px){[data-review-images-panel],[data-ingredients-editor],[data-product-editor],[data-intro-editor]{position:static!important;max-width:100%!important;width:100%!important}.robust-full-layout{display:flex;flex-direction:column;align-items:center}.robust-full-desktop{max-width:100%}.robust-full-mobile{align-self:center;width:180px;max-width:100%}}</style><div class="robust-full-layout" style="position:relative"><div data-intro-editor hidden style="position:absolute;left:0;width:315px;max-width:90%;background:#14283f;border:1px solid #29435e;border-radius:8px;padding:12px 12px 6px;box-sizing:border-box"><div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap"><strong>Introdução do produto</strong><button type="button" class="copy-ficha-btn" data-intro-save style="padding:5px 9px;font-size:12px">Salvar</button></div><label style="display:block;margin-top:8px">Título<textarea data-intro-title maxlength="200" rows="2" style="display:block;width:100%;box-sizing:border-box"></textarea></label><label style="display:block;margin-top:8px">Descrição<textarea data-intro-body maxlength="1200" rows="4" style="display:block;width:100%;box-sizing:border-box"></textarea></label><p class="copy-ficha-note" data-intro-status role="status"></p></div><div data-product-editor hidden style="position:absolute;left:0;width:315px;max-width:90%;background:#14283f;border:1px solid #29435e;border-radius:8px;padding:12px 12px 6px;box-sizing:border-box"><div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap"><strong>Informações do produto</strong><button type="button" class="copy-ficha-btn" data-product-save style="padding:5px 9px;font-size:12px">Salvar</button></div><label style="display:block;margin-top:8px">Título da seção<textarea data-product-title maxlength="200" rows="2" style="display:block;width:100%;box-sizing:border-box"></textarea></label><label style="display:block;margin-top:8px">Título do quadro (opcional)<textarea data-product-subtitle maxlength="200" rows="2" style="display:block;width:100%;box-sizing:border-box"></textarea></label><label style="display:block;margin-top:8px">Texto do quadro<textarea data-product-body maxlength="2000" rows="4" style="display:block;width:100%;box-sizing:border-box"></textarea></label><p class="copy-ficha-note" data-product-status role="status"></p></div><div data-ingredients-editor hidden style="position:absolute;left:0;width:315px;max-width:90%;background:#14283f;border:1px solid #29435e;border-radius:8px;padding:12px 12px 6px;box-sizing:border-box"><div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap"><strong>Textos dos ingredientes</strong><button type="button" class="copy-ficha-btn" data-ingredients-save style="padding:5px 9px;font-size:12px" aria-label="Salvar e validar copy">Salvar</button></div><label style="display:block;margin-top:10px">Título<textarea data-ingredients-title maxlength="200" rows="3" style="display:block;width:100%;box-sizing:border-box"></textarea></label><label style="display:block;margin-top:10px">Texto<textarea data-ingredients-body maxlength="1200" rows="4" style="display:block;width:100%;box-sizing:border-box"></textarea></label><p class="copy-ficha-note" data-ingredients-status role="status"></p></div><div data-review-images-panel hidden style="grid-column:1;position:absolute;left:0;width:315px;max-width:90%;background:#14283f;border:1px solid #29435e;border-radius:8px;padding:8px 12px;box-sizing:border-box"><strong>Imagens das opiniões</strong><p class="copy-ficha-note">Use fotos ilustrativas ou imagens dos autores com autorização.</p><label>Opinião 1 <input type="file" accept="image/png,image/jpeg,image/webp" data-review-image="0"></label><label>Opinião 2 <input type="file" accept="image/png,image/jpeg,image/webp" data-review-image="1"></label><label>Opinião 3 <input type="file" accept="image/png,image/jpeg,image/webp" data-review-image="2"></label><p class="copy-ficha-note" data-review-image-status role="status"></p></div><div class="robust-full-desktop" data-full-preview style="width:360px;overflow:hidden;background:white"></div><div class="robust-full-mobile" data-full-mobile-wrap hidden><span class="robust-full-mobile-label">Celular · página completa</span><div style="display:flex;align-items:center;gap:6px;margin-bottom:8px" aria-label="Zoom da página completa no celular"><button type="button" class="copy-ficha-btn" data-mobile-zoom-minus aria-label="Diminuir zoom do celular">−</button><output data-mobile-zoom-value aria-live="polite">46%</output><button type="button" class="copy-ficha-btn" data-mobile-zoom-plus aria-label="Aumentar zoom do celular">+</button></div><div data-full-mobile style="width:100%;overflow:hidden;background:white"></div></div></div>';heroHost.querySelector('[data-second-previews]').closest('details').after(fullPreview);let reviewAttempt=null,reviewBusy=false;const reviewPanel=fullPreview.querySelector('[data-review-images-panel]'),reviewStatus=reviewPanel.querySelector('[data-review-image-status]');const introPanel=fullPreview.querySelector('[data-intro-editor]'),introTitle=introPanel.querySelector('[data-intro-title]'),introBody=introPanel.querySelector('[data-intro-body]'),introStatus=introPanel.querySelector('[data-intro-status]');introPanel.querySelector('[data-intro-save]').onclick=async event=>{const button=event.currentTarget,id=getContext().deliveryId,saved=firstState(id);if(!id||!saved?.id||!reviewAttempt)return;button.disabled=true;introStatus.textContent='Salvando...';try{const result=await post('/api/agent-tasks/intro-copy',{id_tarefa:saved.id,id_entrega:id,tentativa:reviewAttempt,titulo:introTitle.value,texto:introBody.value});if(getContext().deliveryId!==id||result.solicitacao.id_entrega!==id)throw Error('Entrega alterada durante o salvamento.');showMvpPreview(result.preview);getStorage().setItem(firstKey(id),JSON.stringify({...saved,responseAt:new Date().toISOString(),attempt:result.resposta.tentativa}));firstTimes(id);fullPreview.querySelector('[data-preview-status]').textContent='Página-base · tentativa '+result.resposta.tentativa+' · '+result.resposta.situacao+' · sem vínculo com conta.';introStatus.textContent=''}catch(error){introStatus.textContent=error.message||'Não foi possível salvar.'}finally{button.disabled=false}};const productPanel=fullPreview.querySelector('[data-product-editor]'),productTitle=productPanel.querySelector('[data-product-title]'),productSubtitle=productPanel.querySelector('[data-product-subtitle]'),productBody=productPanel.querySelector('[data-product-body]'),productStatus=productPanel.querySelector('[data-product-status]');productPanel.querySelector('[data-product-save]').onclick=async event=>{const button=event.currentTarget,id=getContext().deliveryId,saved=firstState(id);if(!id||!saved?.id||!reviewAttempt)return;button.disabled=true;productStatus.textContent='Salvando...';try{const result=await post('/api/agent-tasks/product-copy',{id_tarefa:saved.id,id_entrega:id,tentativa:reviewAttempt,titulo:productTitle.value,subtitulo:productSubtitle.value,texto:productBody.value});if(getContext().deliveryId!==id||result.solicitacao.id_entrega!==id)throw Error('Entrega alterada durante o salvamento.');showMvpPreview(result.preview);getStorage().setItem(firstKey(id),JSON.stringify({...saved,responseAt:new Date().toISOString(),attempt:result.resposta.tentativa}));firstTimes(id);fullPreview.querySelector('[data-preview-status]').textContent='Página-base · tentativa '+result.resposta.tentativa+' · '+result.resposta.situacao+' · sem vínculo com conta.';productStatus.textContent=''}catch(error){productStatus.textContent=error.message||'Não foi possível salvar.'}finally{button.disabled=false}};const ingredientsPanel=fullPreview.querySelector('[data-ingredients-editor]'),ingredientsTitle=ingredientsPanel.querySelector('[data-ingredients-title]'),ingredientsBody=ingredientsPanel.querySelector('[data-ingredients-body]'),ingredientsStatus=ingredientsPanel.querySelector('[data-ingredients-status]');ingredientsPanel.querySelector('[data-ingredients-save]').onclick=async event=>{const button=event.currentTarget,id=getContext().deliveryId,saved=firstState(id);if(!id||!saved?.id||!reviewAttempt)return;button.disabled=true;ingredientsStatus.textContent='Salvando...';try{const result=await post('/api/agent-tasks/ingredients-copy',{id_tarefa:saved.id,id_entrega:id,tentativa:reviewAttempt,titulo:ingredientsTitle.value,texto:ingredientsBody.value});if(getContext().deliveryId!==id||result.solicitacao.id_entrega!==id)throw Error('Entrega alterada durante o salvamento.');showMvpPreview(result.preview);getStorage().setItem(firstKey(id),JSON.stringify({...saved,responseAt:new Date().toISOString(),attempt:result.resposta.tentativa}));firstTimes(id);fullPreview.querySelector('[data-preview-status]').textContent='Página-base · tentativa '+result.resposta.tentativa+' · '+result.resposta.situacao+' · sem vínculo com conta.';ingredientsStatus.textContent=''}catch(error){ingredientsStatus.textContent=error.message||'Não foi possível salvar.'}finally{button.disabled=false}};reviewPanel.querySelectorAll('input').forEach(input=>{input.style.cssText='display:inline-block;max-width:68%;font-size:11px;margin:4px 0 4px 8px;vertical-align:middle';input.parentElement.style.cssText='display:flex;align-items:center;justify-content:space-between;gap:6px;min-height:26px';input.onchange=async()=>{const file=input.files?.[0],id=getContext().deliveryId,saved=firstState(id);if(!file||!saved?.id||!reviewAttempt||reviewBusy)return;reviewBusy=true;reviewStatus.textContent='Salvando imagem...';try{if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>2000000)throw Error('Escolha uma imagem JPEG, PNG ou WebP de até 2 MB.');const image=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('Não foi possível ler a imagem.'));reader.readAsDataURL(file)});const result=await post('/api/agent-tasks/review-image',{id_tarefa:saved.id,id_entrega:id,tentativa:reviewAttempt,indice:Number(input.dataset.reviewImage),imagem:image});if(getContext().deliveryId!==id||result.solicitacao.id_entrega!==id)throw Error('Entrega alterada durante o envio. Atualize a prévia.');showMvpPreview(result.preview);getStorage().setItem(firstKey(id),JSON.stringify({...saved,responseAt:new Date().toISOString(),attempt:result.resposta.tentativa}));firstTimes(id);fullPreview.querySelector('[data-preview-status]').textContent='Página-base · tentativa '+result.resposta.tentativa+' · '+result.resposta.situacao+' · sem vínculo com conta.';reviewStatus.textContent='Imagem salva na tentativa '+result.resposta.tentativa+'.';}catch(error){reviewStatus.textContent=error.message||'Não foi possível salvar a imagem.'}finally{reviewBusy=false;input.value=''}}});let fullZoom=30;let applyFullZoom=()=>{};const changeFullZoom=delta=>{fullZoom=Math.max(10,Math.min(100,fullZoom+delta));applyFullZoom()};fullPreview.querySelector('[data-zoom-minus]').onclick=()=>changeFullZoom(-1);fullPreview.querySelector('[data-zoom-plus]').onclick=()=>changeFullZoom(1);let mobileZoom=46;let applyMobileZoom=()=>{};const changeMobileZoom=delta=>{mobileZoom=Math.max(10,Math.min(100,mobileZoom+delta));applyMobileZoom()};fullPreview.querySelector('[data-mobile-zoom-minus]').onclick=()=>changeMobileZoom(-1);fullPreview.querySelector('[data-mobile-zoom-plus]').onclick=()=>changeMobileZoom(1);
  function showMvpPreview(preview){if(!preview?.html)throw Error('A Response não contém uma página HTML para prévia.');reviewAttempt=preview.attempt;refreshPreparationStep();const doc=new DOMParser().parseFromString(preview.html,'text/html');const introPattern=/<section class="intro"><div class="container section"><h2(?: data-copy-approved="user")?>[^<]*<\/h2><p(?: class="intro-copy" data-copy-approved="user")?>[^<]*<\/p>(?:<p>[^<]*<\/p>)*(?=<picture>|<img)/g;const introCompatible=[...preview.html.matchAll(introPattern)].length===1;const introSection=[...doc.querySelectorAll('section.intro')].find(x=>x.querySelector('.context-image'));introPanel.hidden=false;if(introCompatible&&introSection){introTitle.value=introSection.querySelector('h2')?.textContent||'';introBody.value=introSection.querySelector('p')?.textContent||'';introStatus.textContent=''}const split=doc.querySelector('.info-split'),productSection=split?.closest('section'),productInfo=split?.querySelector('.info-panel');const productCompatible=!!(productSection&&productInfo)&&([...preview.html.matchAll(/<h2(?: data-copy-approved="user")?>[^<]*<\/h2>(?=<div class="info-split">)/g)].length===1)&&([...preview.html.matchAll(/<div class="info-panel">[\s\S]*?<\/div>/g)].length===1);productPanel.hidden=false;if(productCompatible){productTitle.value=productSection.querySelector('h2')?.textContent||'';productSubtitle.value=productInfo.querySelector('h3')?.textContent||'';const block=productInfo.querySelector('.product-copy');if(block){const copy=block.cloneNode(true);copy.querySelectorAll('br').forEach(br=>br.replaceWith(doc.createTextNode('\n')));productBody.value=copy.textContent}else productBody.value=[...productInfo.querySelectorAll('p')].map(x=>x.textContent).join('\n\n');productStatus.textContent=productSection.querySelector('h2[data-copy-approved="user"]')&&productInfo.querySelector('h3[data-copy-approved="user"]')&&productInfo.querySelector('.product-copy[data-copy-approved="user"]')?'':''}const ingredients=doc.querySelector('.ingredients-section');const ingredientsCompatible=!!ingredients&&([...preview.html.matchAll(/<section class="ingredients-section"><div class="container section"><h2(?: data-copy-approved="user")?>[^<]*<\/h2><p class="ingredients-lead"(?: data-copy-approved="user")?>[^<]*<\/p>/g)].length===1);ingredientsPanel.hidden=false;const reviewCompatible=([...preview.html.matchAll(/<article class="review-card">[\s\S]*?<\/article>/g)].length===3);reviewPanel.hidden=false;const missing=[];if(!introCompatible)missing.push('introdução');if(!productCompatible)missing.push('informações do produto');if(!ingredientsCompatible)missing.push('ingredientes');if(!reviewCompatible)missing.push('opiniões');const editorWarning=fullPreview.querySelector('[data-editors-warning]');editorWarning.hidden=!missing.length;editorWarning.textContent=missing.length?'Esta página não possui estrutura compatível para editar: '+missing.join(' e ')+'.':'';if(ingredientsCompatible){ingredientsTitle.value=ingredients.querySelector('h2')?.textContent||'';ingredientsBody.value=ingredients.querySelector('.ingredients-lead')?.textContent||'';ingredientsStatus.textContent=ingredients.querySelector('h2[data-copy-approved="user"]')&&ingredients.querySelector('.ingredients-lead[data-copy-approved="user"]')?'':''}const editorStates=[[introPanel,introStatus,introCompatible,'Introdução'],[productPanel,productStatus,productCompatible,'Informações do produto'],[ingredientsPanel,ingredientsStatus,ingredientsCompatible,'Ingredientes'],[reviewPanel,reviewStatus,reviewCompatible,'Opiniões']];for(const [panel,status,compatible,name] of editorStates){panel.style.borderColor=compatible?'#29435e':'#ef5350';panel.querySelectorAll('textarea,input,button').forEach(control=>{control.disabled=!compatible});if(!compatible){panel.style.top='0px';panel.querySelectorAll('textarea').forEach(control=>{control.value=''});status.style.color='#ff8b8b';status.textContent=name+': seção ausente ou incompatível nesta página.'}else{status.style.color='';if(status.textContent.includes('seção ausente ou incompatível'))status.textContent=''}}doc.querySelectorAll('script,iframe,object,embed,base,form').forEach(node=>node.remove());for(const image of doc.querySelectorAll('img[src]')){const src=image.getAttribute('src').replace(/^\.\//,'');if(preview.images?.[src])image.setAttribute('src',preview.images[src]);else image.removeAttribute('src')}for(const element of doc.querySelectorAll('*'))for(const attr of [...element.attributes])if(/^on/i.test(attr.name))element.removeAttribute(attr.name);const icon=doc.querySelector('link[rel~="icon"]');const iconPath=icon?.getAttribute('href')?.replace(/^\.\//,'');const iconData=iconPath&&preview.images?.[iconPath];doc.querySelectorAll('link,meta[http-equiv]').forEach(node=>node.remove());if(iconData&&/^data:image\/(?:x-icon|png|jpeg|webp|gif);base64,/i.test(iconData)){const safeIcon=doc.createElement('link');safeIcon.rel='icon';safeIcon.href=iconData;doc.head.append(safeIcon)}const nonce=crypto.randomUUID().replace(/-/g,'');const csp=doc.createElement('meta');csp.httpEquiv='Content-Security-Policy';csp.content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'nonce-"+nonce+"'; connect-src 'none'; form-action 'none'; base-uri 'none'";doc.head.prepend(csp);const hide=doc.createElement('style');hide.textContent='html,body{scrollbar-width:none!important}::-webkit-scrollbar{display:none!important}';doc.head.append(hide);const bridge=doc.createElement('script');bridge.nonce=nonce;bridge.textContent=`(()=>{function report(){const e=document.scrollingElement;parent.postMessage({kind:'hub-preview-scroll',height:e.scrollHeight,top:e.scrollTop,viewport:e.clientHeight,width:e.scrollWidth,visible:e.clientWidth},'*')}addEventListener('scroll',report,{passive:true});addEventListener('resize',report);addEventListener('load',report);addEventListener('message',e=>{if(e.source===parent&&e.data?.kind==='hub-preview-set-scroll'){window.scrollTo(0,Math.max(0,Number(e.data.value)||0))}});setTimeout(report,100)})();`;doc.body.append(bridge);const html='<!doctype html>'+doc.documentElement.outerHTML;const openPage=fullPreview.querySelector('[data-open-page]');if(openPage.dataset.blobUrl)URL.revokeObjectURL(openPage.dataset.blobUrl);const pageUrl=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}));openPage.href=pageUrl;openPage.dataset.blobUrl=pageUrl;openPage.hidden=false;const targets=heroHost.querySelectorAll('.robust-previews:not([data-second-previews]) .robust-preview');targets.forEach((target,index)=>{target.querySelectorAll(':scope > :not(iframe)').forEach(node=>node.hidden=true);target.querySelectorAll(':scope > iframe').forEach(node=>node.remove());const frame=document.createElement('iframe');frame.setAttribute('sandbox','allow-scripts');frame.title=index?'Prévia celular da página recebida':'Prévia computador da página recebida';frame.srcdoc=html;const viewportWidth=index?393:1200,viewportHeight=index?852:576;target.style.position='relative';target.style.overflow='hidden';frame.style.cssText='position:absolute;top:0;left:0;border:0;width:'+viewportWidth+'px;height:'+viewportHeight+'px;transform-origin:top left;background:white';target.append(frame);const scaleFrame=()=>{if(frame.isConnected)frame.style.transform='scale('+(target.clientWidth/viewportWidth)+')'};new ResizeObserver(scaleFrame).observe(target);scaleFrame();if(!index){let label=target.parentElement.nextElementSibling;if(!label?.matches('[data-desktop-dimensions]')){label=document.createElement('p');label.dataset.desktopDimensions='';label.style.cssText='text-align:center;color:#a9c2df;font-size:12px;margin:10px 0 0';target.parentElement.after(label)}label.textContent='Área simulada: 1200 × 576 px (referência)'}if(index){const device=target.parentElement;device.querySelector('[data-external-scroll]')?.remove();const control=document.createElement('div');control.dataset.externalScroll='';control.style.cssText='position:absolute;left:100%;top:10%;height:78%;display:flex;flex-direction:column;align-items:center;gap:4px;color:#9fb6ce;font-size:10px';control.innerHTML='<span>Rolagem</span><input type="range" min="0" max="0" value="0" aria-label="Rolar prévia do celular" style="writing-mode:vertical-lr;direction:rtl;flex:1;width:18px"><span data-overflow-note></span>';device.style.position='relative';device.append(control);const slider=control.querySelector('input');slider.addEventListener('input',()=>frame.contentWindow?.postMessage({kind:'hub-preview-set-scroll',value:Number(slider.value)},'*'));const listener=event=>{if(event.source!==frame.contentWindow||event.data?.kind!=='hub-preview-scroll')return;if(!frame.isConnected){window.removeEventListener('message',listener);return}const data=event.data;slider.max=Math.max(0,data.height-data.viewport);slider.value=Math.min(Number(slider.max),data.top);control.hidden=Number(slider.max)<=1&&data.width<=data.visible+1;control.querySelector('[data-overflow-note]').textContent=data.width>data.visible+1?'Há rolagem horizontal':''};window.addEventListener('message',listener)}});const host=fullPreview.querySelector('[data-full-preview]');host.replaceChildren();const iframe=document.createElement('iframe');iframe.setAttribute('sandbox','allow-same-origin');iframe.setAttribute('scrolling','no');iframe.title='Página completa recebida';iframe.srcdoc=html;iframe.style.cssText='display:block;border:0;width:1200px;height:1px;transform-origin:top left;background:white;overflow:hidden';let contentHeight=1;const resizeFull=()=>{const scale=Math.min(fullZoom/100,host.clientWidth/1200);iframe.style.height=contentHeight+'px';iframe.style.transform='scale('+scale+')';host.style.height=Math.ceil(contentHeight*scale)+'px';fullPreview.querySelector('[data-zoom-value]').textContent=Math.round(scale*100)+'%';const introSection=iframe.contentDocument?.querySelector('.context-image')?.closest('section');if(introSection){const hostRect=host.getBoundingClientRect(),layoutRect=host.parentElement.getBoundingClientRect();introPanel.style.top=Math.max(0,host.offsetTop+introSection.offsetTop*scale)+'px';introPanel.style.left=Math.max(0,hostRect.left-layoutRect.left-introPanel.offsetWidth-20)+'px';introPanel.style.maxWidth=Math.max(0,hostRect.left-layoutRect.left-20)+'px'}const productSection=iframe.contentDocument?.querySelector('.info-split')?.closest('section');if(productSection){const hostRect=host.getBoundingClientRect(),layoutRect=host.parentElement.getBoundingClientRect();productPanel.style.top=Math.max(0,host.offsetTop+productSection.offsetTop*scale)+'px';productPanel.style.left=Math.max(0,hostRect.left-layoutRect.left-productPanel.offsetWidth-20)+'px';productPanel.style.maxWidth=Math.max(0,hostRect.left-layoutRect.left-20)+'px'}const ingredientsSection=iframe.contentDocument?.querySelector('.ingredients-section');if(ingredientsSection){const hostRect=host.getBoundingClientRect(),layoutRect=host.parentElement.getBoundingClientRect();ingredientsPanel.style.top=Math.max(0,host.offsetTop+ingredientsSection.offsetTop*scale)+'px';ingredientsPanel.style.left=Math.max(0,hostRect.left-layoutRect.left-ingredientsPanel.offsetWidth-20)+'px';ingredientsPanel.style.maxWidth=Math.max(0,hostRect.left-layoutRect.left-20)+'px'}const section=iframe.contentDocument?.querySelector('.review-section');if(section){const hostRect=host.getBoundingClientRect(),layoutRect=host.parentElement.getBoundingClientRect();reviewPanel.style.top=Math.max(0,host.offsetTop+section.offsetTop*scale)+'px';reviewPanel.style.left=Math.max(0,hostRect.left-layoutRect.left-reviewPanel.offsetWidth-20)+'px';reviewPanel.style.maxWidth=Math.max(0,hostRect.left-layoutRect.left-20)+'px'}if(innerWidth>850){let bottom=0;for(const panel of [introPanel,productPanel,ingredientsPanel,reviewPanel]){if(panel.hidden)continue;const top=Math.max(parseFloat(panel.style.top)||0,bottom);panel.style.top=top+'px';bottom=top+panel.offsetHeight+12}}};applyFullZoom=()=>{host.style.width=(1200*fullZoom/100)+'px';resizeFull()};iframe.addEventListener('load',()=>{const page=iframe.contentDocument;if(!page?.body)return;const measure=()=>{if(!iframe.isConnected)return;contentHeight=Math.max(1,page.body.scrollHeight,page.body.offsetHeight);resizeFull();};new ResizeObserver(measure).observe(page.body);page.querySelectorAll('img').forEach(img=>img.addEventListener('load',measure,{once:true}));measure()});new ResizeObserver(()=>{if(iframe.isConnected)resizeFull()}).observe(host);host.append(iframe);applyFullZoom();const mobileWrap=fullPreview.querySelector('[data-full-mobile-wrap]');const mobileHost=fullPreview.querySelector('[data-full-mobile]');mobileHost.replaceChildren();mobileWrap.hidden=false;const mobileFrame=document.createElement('iframe');mobileFrame.setAttribute('sandbox','allow-same-origin');mobileFrame.setAttribute('scrolling','no');mobileFrame.title='Página completa recebida em celular';mobileFrame.srcdoc=html;mobileFrame.style.cssText='display:block;border:0;width:393px;height:1px;transform-origin:top left;background:white;overflow:hidden';let mobileHeight=1;const resizeMobile=()=>{const scale=Math.min(mobileZoom/100,mobileHost.clientWidth/393);mobileFrame.style.height=mobileHeight+'px';mobileFrame.style.transform='scale('+scale+')';mobileHost.style.height=Math.ceil(mobileHeight*scale)+'px';fullPreview.querySelector('[data-mobile-zoom-value]').textContent=Math.round(scale*100)+'%'};applyMobileZoom=()=>{mobileWrap.style.width=(393*mobileZoom/100)+'px';resizeMobile()};mobileFrame.addEventListener('load',()=>{const page=mobileFrame.contentDocument;if(!page?.body)return;const measure=()=>{if(!mobileFrame.isConnected)return;mobileHeight=Math.max(1,page.body.scrollHeight,page.body.offsetHeight);resizeMobile()};new ResizeObserver(measure).observe(page.body);page.querySelectorAll('img').forEach(img=>img.addEventListener('load',measure,{once:true}));measure()});new ResizeObserver(()=>{if(mobileFrame.isConnected)resizeMobile()}).observe(mobileHost);mobileHost.append(mobileFrame);applyMobileZoom();fullPreview.querySelector('[data-preview-status]').textContent='Página-base · tentativa '+preview.attempt+' · sem vínculo com conta.'}
  fullPreview.querySelector('[data-refresh-preview]').onclick=()=>firstFoldFdp.querySelector('[data-first-response]').click();
  const firstKey=id=>'hub:robust-first-fdp:v1:'+encodeURIComponent(id),firstStatus=firstFoldFdp.querySelector('[data-first-status]');
  function firstState(id){try{return JSON.parse(getStorage().getItem(firstKey(id))||'null')}catch{return null}}
  const robustBaseKey=id=>'hub:robust-approved-base:v1:'+encodeURIComponent(id);
  const preparedBaseKey=id=>'hub:robust-prepared-base:v1:'+encodeURIComponent(id);
  function refreshPreparationStep(){const context=getContext();find('[data-preparation-fdp]').hidden=context.presellType==='robusta';const details=find('[data-preparation-details]'),button=find('[data-agent-prepare]'),notice=find('[data-preparation-next]');if(context.presellType!=='robusta'){button.style.backgroundColor='';button.style.borderColor='';notice.textContent='';return}details.open=true;const base=savedRobustBase(context.deliveryId),selected=!!(base&&reviewAttempt&&base.tentativa===reviewAttempt&&base.id_tarefa===firstState(context.deliveryId)?.id);let done=null;try{done=JSON.parse(getStorage().getItem(preparedBaseKey(context.deliveryId))||'null')}catch{}const finish=fullPreview.querySelector('[data-use-robust-base]');finish.style.backgroundColor=selected?'#168047':'';finish.style.borderColor=selected?'#168047':'';finish.setAttribute('aria-pressed',String(selected));finish.textContent=selected?'Pré-sell finalizada':'Finalizar pré-sell';const prepared=selected&&done?.id_tarefa===base.id_tarefa&&done?.tentativa===base.tentativa&&done?.fingerprint===base.fingerprint;button.style.backgroundColor=selected&&!prepared?'#b52232':'';button.style.borderColor=selected&&!prepared?'#b52232':'';notice.textContent=!selected?'Finalize a pré-sell na prévia da página completa antes de preparar as páginas por conta.':prepared?'Páginas preparadas para esta versão. Continue pela revisão.':'Pré-sell finalizada. Próximo passo: analisar e preparar as páginas por conta.';}
  function savedRobustBase(id){try{return JSON.parse(getStorage().getItem(robustBaseKey(id))||'null')}catch{return null}}
  async function verifyRobustBase(context){if(context.presellType!=='robusta')return;const saved=firstState(context.deliveryId),base=savedRobustBase(context.deliveryId);if(!saved?.id||!base||base.id_tarefa!==saved.id||base.tentativa!==Number(saved.attempt)||base.sourceDirectory!==find('#agent-source').value.trim())throw Error('Use a prévia atual como base antes de preparar as páginas por conta.');const result=await post('/api/agent-tasks/robust-base',{id_tarefa:base.id_tarefa,id_entrega:context.deliveryId,tentativa:base.tentativa});if(getContext().deliveryId!==context.deliveryId||getContext().presellType!=='robusta'||firstState(context.deliveryId)?.id!==base.id_tarefa||Number(firstState(context.deliveryId)?.attempt)!==base.tentativa||savedRobustBase(context.deliveryId)?.fingerprint!==base.fingerprint||find('#agent-source').value.trim()!==base.sourceDirectory||result.fingerprint!==base.fingerprint||result.sourceDirectory!==base.sourceDirectory)throw Error('A base aprovada mudou; confira a prévia e selecione-a novamente.');}
  fullPreview.querySelector('[data-use-robust-base]').onclick=async event=>{const button=event.currentTarget,context=getContext(),saved=firstState(context.deliveryId),attempt=reviewAttempt;if(context.presellType!=='robusta'||!saved?.id||!attempt||Number(saved.attempt)!==attempt){firstStatus.textContent='Receba a prévia atual antes de selecioná-la como base.';return}button.disabled=true;try{const result=await post('/api/agent-tasks/robust-base',{id_tarefa:saved.id,id_entrega:context.deliveryId,tentativa:attempt});if(getContext().deliveryId!==context.deliveryId||firstState(context.deliveryId)?.id!==saved.id||Number(firstState(context.deliveryId)?.attempt)!==attempt)throw Error('A entrega ou prévia mudou; selecione a base novamente.');getStorage().setItem(robustBaseKey(context.deliveryId),JSON.stringify(result));find('#agent-source').value=result.sourceDirectory;saveSelection();firstStatus.textContent='Prévia '+attempt+' selecionada como base para as páginas por conta.';refreshPreparationStep()}catch(error){firstStatus.textContent=error.message||'Não foi possível selecionar a base.'}finally{button.disabled=false}};
  function firstTimes(id){const s=firstState(id);for(const [selector,value] of [['[data-first-request-time]',s?.requestAt],['[data-first-response-time]',s?.responseAt]]){const e=firstFoldFdp.querySelector(selector);e.style.cssText='display:block;font-size:10px;opacity:.7';e.textContent=value?new Date(value).toLocaleString('pt-BR'):''}}
  let restoreSequence=0;
  async function restoreSavedPreview(id){
    const sequence=++restoreSequence,saved=firstState(id),attempt=Number(saved?.attempt);
    if(!id||!saved?.id||!Number.isInteger(attempt)||attempt<1)return;
    fullPreview.querySelector('[data-preview-status]').textContent='Restaurando última prévia recebida...';
    try{const result=await post('/api/agent-tasks/receive',{id_tarefa:saved.id,tentativa:attempt});
      const current=firstState(id);if(sequence!==restoreSequence||getContext().deliveryId!==id||getContext().presellType!=='robusta'||current?.id!==saved.id||Number(current?.attempt)!==attempt)return;
      if(result.solicitacao.id_entrega!==id||result.solicitacao.tipo!=='presell_robusta_mvp'||result.resposta.tentativa!==attempt||result.resposta.situacao==='bloqueada'||!result.preview)throw Error('A prévia salva não corresponde à entrega.');
      showMvpPreview(result.preview);fullPreview.querySelector('[data-preview-status]').textContent='Página-base · tentativa '+attempt+' · '+result.resposta.situacao+' · sem vínculo com conta.';
    }catch(error){if(sequence===restoreSequence&&getContext().deliveryId===id)fullPreview.querySelector('[data-preview-status]').textContent='Não foi possível restaurar a prévia: '+(error.message||'erro de leitura');}
  }
  firstFoldFdp.querySelector('[data-first-request]').onclick=async event=>{const button=event.currentTarget,context=getContext(),id=context.deliveryId;if(!id){firstStatus.textContent='Selecione uma entrega.';return}button.disabled=true;try{const referenceUrl=firstReference.value.trim();if(!referenceUrl)throw Error('Informe a página adicional de referência.');if(referenceUrl){let parsed;try{parsed=new URL(referenceUrl)}catch{throw Error('Informe uma URL válida para a página adicional.')}if(!['https:','http:'].includes(parsed.protocol)||parsed.username||parsed.password)throw Error('Informe uma URL HTTP ou HTTPS sem credenciais.')}const dtcUrl=firstDtc.value.trim();if(dtcUrl){let parsedDtc;try{parsedDtc=new URL(dtcUrl)}catch{throw Error('Informe uma URL válida para a DTC.')}if(!['https:','http:'].includes(parsedDtc.protocol)||parsedDtc.username||parsedDtc.password)throw Error('Informe uma URL HTTP ou HTTPS sem credenciais para a DTC.')}if(!captureFavicon&&!noFavicon.checked)throw Error('Capture ou cole o favicon, ou marque que a página não terá favicon.');requireLogoDecision(id);getStorage().setItem(firstReferenceKey(id),referenceUrl);getStorage().setItem(firstDtcKey(id),dtcUrl);const data={deliveryId:id,presellType:'robusta',product:context.product||'',country:context.country||'',affiliateUrl:context.affiliateUrl||'',additionalReferenceUrl:referenceUrl,dtcUrl,platform:find('#agent-platform').value,deviceTarget:'computador, tablet e celular',reference:'MemoHoney, modelo visual da prévia robusta',fields:robustHero.getValue(),assets:{productImage:modalImage?.path||'',brandLogo:noLogo.checked?'':(brandLogo?.path||''),semLogotipo:noLogo.checked,captureDirectory,favicon:noFavicon.checked?'':captureFavicon,semFavicon:noFavicon.checked},robustLayout:{css:robustHeroCss,desktopMarkup:robustHeroMarkup('desktop'),mobileMarkup:robustHeroMarkup('mobile'),secondFold:{css:secondFoldCss,desktopMarkup:secondFoldMarkup('desktop'),mobileMarkup:secondFoldMarkup('mobile')}}};const instructions='Prepare uma página robusta completa local para revisão, seguindo a skill pagina-robusta e as skills de copy disponíveis. Pesquise a oferta pelo link direto da DTC em dados.dtcUrl, pelo link de afiliado e pela página adicional informada. Na DTC, verifique garantia, prazo, condições de reembolso, preços e frete, registrando fontes e pendências; confirme os dados em fontes confiáveis; use o produto salvo, dados.assets, dados.fields e dados.robustLayout. Preserve textos existentes, indique fontes e pendências e não invente alegações. Atenda computador, tablet e celular. Gere arquivos em tentativa-NN/arquivos e liste-os em arquivos da resposta pelo contrato troca-hub-agentes. Implemente feedback imediato discreto no idioma da página nos elementos de afiliado, com indicador e texto de carregamento, bloqueio de repetição por cerca de 3 segundos e restauração no pageshow. Preserve links sem JavaScript, teclado, leitores de tela, nova aba, movimento reduzido e animação do X sem girar a mensagem. Instale a trava de captura antes do listener de tracking; deixe passar o primeiro clique e bloqueie eventos repetidos, preservando sub1 a sub5 e sub6. Teste com destino e coletor simulados, sem eventos reais. Inclua o favicon de dados.assets.favicon no HTML e nos arquivos da resposta; se dados.assets.semFavicon estiver marcado, não inclua favicon. Não configure contas, destinos, hospedagem ou tracking e não publique.';const result=await post('/api/agent-tasks/create',{tipo:'presell_robusta_mvp',id_entrega:id,instrucoes:instructions,dados:data});if(getContext().deliveryId!==id)throw Error('A entrega mudou; a solicitação foi criada para a entrega anterior.');const old=firstState(id);getStorage().setItem(firstKey(id),JSON.stringify({id:result.solicitacao.id_tarefa,path:result.caminho,requestAt:new Date().toISOString(),history:old?[...(old.history||[]),{id:old.id,path:old.path,requestAt:old.requestAt,responseAt:old.responseAt}]:[]}));firstTimes(id);const message=['Processe a Request FDP da Pré-sell robusta e prepare a página-base completa para revisão, seguindo os dados e instruções da solicitação.','Entrega: '+id,'Produto: '+(data.product||'não informado'),'Tarefa: '+result.solicitacao.id_tarefa,'Request: '+result.caminho,'Dispositivos: computador, tablet e celular.','Leia a solicitação e as skills de página robusta e copy fornecidas; registre uma Response conforme o contrato troca-hub-agentes. Não publique nem configure contas, destinos ou tracking.'].join('\n');const copied=await copyPresellRequestInstruction(message,navigator.clipboard?.writeText?.bind(navigator.clipboard));if(copied)firstStatus.textContent='Request criada e instrução copiada. Cole no chat com Ctrl+V.';else{firstStatus.textContent='Request criada; não foi possível copiar. Copie a instrução abaixo:';const fallback=document.createElement('textarea');fallback.readOnly=true;fallback.value=message;fallback.setAttribute('aria-label','Instrução da Request da Pré-sell robusta');fallback.style.cssText='display:block;width:100%;min-height:130px;margin-top:8px';firstStatus.append(fallback)}}catch(error){firstStatus.textContent=error.message}finally{button.disabled=false}};
  firstFoldFdp.querySelector('[data-first-response]').onclick=async event=>{const button=event.currentTarget,id=getContext().deliveryId,saved=firstState(id);if(!id||!saved?.id){firstStatus.textContent='Envie primeiro a Request desta entrega.';return}button.disabled=true;try{const result=await post('/api/agent-tasks/receive',{id_tarefa:saved.id});if(getContext().deliveryId!==id||result.solicitacao.id_entrega!==id||result.solicitacao.tipo!=='presell_robusta_mvp')throw Error('A resposta não corresponde a esta entrega.');if(result.resposta.situacao==='bloqueada'){firstStatus.textContent='Resposta bloqueada: '+result.resposta.resumo;return}const files=result.resposta.arquivos.map(item=>item.caminho).join(', ');showMvpPreview(result.preview);getStorage().setItem(firstKey(id),JSON.stringify({...saved,responseAt:new Date().toISOString(),attempt:result.resposta.tentativa}));firstTimes(id);fullPreview.querySelector('[data-preview-status]').textContent='Página-base · tentativa '+result.resposta.tentativa+' · '+result.resposta.situacao+' · sem vínculo com conta.';firstStatus.textContent='Resposta recebida: '+(result.resposta.resumo||'')+(files?' · Arquivos: '+files:'')+(result.resposta.pendencias?.length?' · Pendências: '+result.resposta.pendencias.join('; '):'');}catch(error){firstStatus.textContent=error.message}finally{button.disabled=false}};
  const framing = mountFramingEditor({host:find('[data-presell-framing]'), getContext, getStorage});
  let captureDelivery = '';
  let captureDirectory = '';
  let captureFavicon = '';
  const noFavicon=firstSummary.querySelector('[data-no-favicon]'),faviconKey=id=>(getContext().presellType==='robusta'?'hub:robust-no-favicon:v1:':'hub:popup-no-favicon:v1:')+encodeURIComponent(id);
  noFavicon.addEventListener('change',()=>{const id=getContext().deliveryId;if(id)getStorage().setItem(faviconKey(id),noFavicon.checked?'1':'0')});
  const manualPanel = document.createElement('section');
  manualPanel.hidden = false;
  manualPanel.innerHTML = '<div class="copy-ficha-actions"><button type="button" class="copy-ficha-btn" data-capture-paste="desktop">Colar imagem desktop</button><button type="button" class="copy-ficha-btn" data-capture-paste="mobile">Colar imagem celular</button></div><p class="copy-ficha-note" data-manual-capture-status role="status" aria-live="polite"></p>';
  find('[data-agent-capture-status]').after(manualPanel);
  const capturePasteButtons = {};
  for (const device of ['desktop', 'mobile']) {
    const button = manualPanel.querySelector('[data-capture-paste="' + device + '"]');
    capturePasteButtons[device] = button;
    button.onclick = async () => {
      const id = getContext().deliveryId, notice = manualPanel.querySelector('[data-manual-capture-status]');
      if (!id) { notice.textContent = 'Selecione uma entrega.'; return; }
      for (const b of Object.values(capturePasteButtons)) b.disabled = true;
      try {
        if (!navigator.clipboard?.read) throw new Error('Leitura de imagens indisponível neste navegador.');
        const items = await navigator.clipboard.read(); let blob = null;
        for (const item of items) if (item.types.includes('image/png')) { blob = await item.getType('image/png'); break; }
        if (!blob || blob.size > 5 * 1024 * 1024) throw new Error('Copie uma imagem PNG de até 5 MB.');
        const data = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(new Error('Não foi possível ler a imagem.')); reader.readAsDataURL(blob); });
        const image = new Image(); image.src = data; await image.decode();
        if (getContext().deliveryId !== id) throw new Error('A entrega mudou; cole novamente.');
        notice.textContent = 'Salvando captura…';
        await post('/api/presell/capture/manual', { deliveryId:id, [device]:data.split(',')[1] });
        if (getContext().deliveryId !== id) return;
        const result = await post('/api/presell/capture/latest', { deliveryId:id });
        if (getContext().deliveryId !== id) return;
        showCaptures(result);
        notice.textContent = 'Imagem ' + (device === 'desktop' ? 'desktop' : 'celular') + ' salva.';
      } catch (error) { notice.textContent = 'Não foi possível colar: ' + error.message; }
      finally { for (const b of Object.values(capturePasteButtons)) b.disabled = false; }
    };
  }
  let modalImage = null, deviceImages = {}, normalizationCandidates = {};
  const mobileImagePanel=document.createElement('div');
  mobileImagePanel.className='presell-modal-image presell-image-tile';
  mobileImagePanel.innerHTML='<strong>Produto · celular</strong><div class="presell-asset-preview" data-mobile-image-preview></div><p class="copy-ficha-note" data-mobile-image-status role="status">Celular usa a imagem do computador.</p><button type="button" class="copy-ficha-btn" data-mobile-image-paste>Colar imagem para celular</button><button type="button" class="copy-ficha-btn" data-mobile-use-desktop>Usar imagem do computador no celular</button>';
  find('[data-modal-image-paste]').textContent='Colar imagem para computador';
  find('[data-modal-original-select]').after(mobileImagePanel);
  const mobileImagePreference=id=>'hub:presell-mobile-original:v1:'+encodeURIComponent(versionScope(id));
  mobileImagePanel.querySelector('[data-mobile-use-desktop]').onclick=()=>{const id=getContext().deliveryId;if(!modalImage||modalImage.deliveryId!==id)return;try{const desktop=normalizationCandidates.desktop?.identity===deviceImages.desktop?.identity?normalizationCandidates.desktop:modalImage;getStorage().setItem(mobileImagePreference(id),'desktop');deviceImages.mobile={path:desktop.path,identity:desktop.identity};framing.setDeviceImage('mobile',desktop.src,id,desktop.identity);mobileImagePanel.querySelector('[data-mobile-image-status]').textContent='Celular usa a imagem do computador. Confira e salve o enquadramento.';mobileImagePanel.querySelector('[data-mobile-image-preview]').replaceChildren();renderImageChoices()}catch(error){mobileImagePanel.querySelector('[data-mobile-image-status]').textContent=error.message}};
  async function showMobileImage(result,id) {
    const image=new Image();image.alt='Imagem do produto para celular';image.src='data:image/png;base64,'+result.data;await image.decode();
    if(getContext().deliveryId!==id||!modalImage||modalImage.deliveryId!==id)return;
    if(!image.naturalWidth||!image.naturalHeight)throw new Error('Imagem móvel inválida.');
    const bytes=await (await fetch(image.src)).arrayBuffer(),digest=await crypto.subtle.digest('SHA-256',bytes),identity=Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
    if(getContext().deliveryId!==id)return;
    image.style.cssText='display:block;max-width:240px;max-height:180px;object-fit:contain;border-radius:8px;background:#fff';
    mobileImagePanel.querySelector('[data-mobile-image-preview]').replaceChildren(image);
    deviceImages.mobile={path:result.path,identity};framing.setDeviceImage('mobile',image.src,id,identity,true);
    mobileImagePanel.querySelector('[data-mobile-image-status]').textContent='Imagem própria para celular salva. Confira e salve o enquadramento.';
  }
  mobileImagePanel.querySelector('[data-mobile-image-paste]').onclick=async()=>{
    const id=getContext().deliveryId,notice=mobileImagePanel.querySelector('[data-mobile-image-status]');
    try{
      if(!id||!modalImage||modalImage.deliveryId!==id)throw new Error('Cole primeiro a imagem do computador.');
      if(!navigator.clipboard?.read)throw new Error('Leitura de imagens indisponível neste navegador.');
      const items=await navigator.clipboard.read();let blob=null;for(const item of items)if(item.types.includes('image/png')){blob=await item.getType('image/png');break}
      if(!blob||blob.size>5*1024*1024)throw new Error('Copie uma imagem PNG de até 5 MB.');
      const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(new Error('Não foi possível ler a imagem.'));reader.readAsDataURL(blob)});
      if(getContext().deliveryId!==id)throw new Error('A entrega mudou; cole novamente.');
      const result=await post('/api/presell/modal-image/save',{deliveryId:id,device:'mobile',data});if(getContext().deliveryId!==id)return;getStorage().setItem(mobileImagePreference(id),'mobile');await showMobileImage(result,id);framing.reconcileImageApproval();renderImageChoices();
    }catch(error){notice.textContent='Não foi possível colar a imagem: '+error.message}
  };
  let brandLogo = null, logoRequest = 0, faqReference = null, faqReferenceRequest = 0;
  const adsImagePanel=document.createElement('div');adsImagePanel.className='presell-image-tile presell-ads-image-tile';
  adsImagePanel.innerHTML='<strong>Imagens do produto para Google Ads</strong><p class="copy-ficha-note">Cole até duas imagens para ajustar antes do envio.</p><div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px">'+[1,2].map(slot=>'<div data-ads-slot="'+slot+'" style="min-width:0"><div data-ads-preview style="height:78px;display:flex;align-items:center"></div><button type="button" class="copy-ficha-btn" data-ads-paste>Colar imagem '+slot+'</button><p class="copy-ficha-note" data-ads-status role="status">Nenhuma imagem.</p></div>').join('')+'</div>';
  find('.presell-images-row').append(adsImagePanel);
  let adsImageRequest=0;
  async function showAdsImage(result,id,request,slot){const panel=adsImagePanel.querySelector('[data-ads-slot="'+slot+'"]'),image=new Image();image.alt='Imagem '+slot+' para Google Ads';image.src='data:image/png;base64,'+result.data;await image.decode();if(getContext().deliveryId!==id||request!==adsImageRequest)return;image.style.cssText='display:block;max-width:100%;max-height:72px;object-fit:contain';panel.querySelector('[data-ads-preview]').replaceChildren(image);panel.querySelector('[data-ads-status]').textContent='Salva · '+image.naturalWidth+' × '+image.naturalHeight+' px';}
  async function loadAdsImage(id){const request=++adsImageRequest;await Promise.all([1,2].map(async slot=>{const panel=adsImagePanel.querySelector('[data-ads-slot="'+slot+'"]'),status=panel.querySelector('[data-ads-status]');panel.querySelector('[data-ads-preview]').replaceChildren();if(!id){status.textContent='Selecione uma entrega.';return}try{const result=await post('/api/presell/ads-image/latest',{deliveryId:id,slot});if(getContext().deliveryId!==id||request!==adsImageRequest)return;if(result.found)await showAdsImage(result,id,request,slot);else status.textContent='Nenhuma imagem.'}catch(error){if(getContext().deliveryId===id&&request===adsImageRequest)status.textContent='Não foi possível carregar: '+error.message}}))}
  for(const slot of [1,2]){const panel=adsImagePanel.querySelector('[data-ads-slot="'+slot+'"]');panel.querySelector('[data-ads-paste]').onclick=async()=>{const id=getContext().deliveryId,status=panel.querySelector('[data-ads-status]'),request=adsImageRequest;if(!id){status.textContent='Selecione uma entrega.';return}try{if(!navigator.clipboard?.read)throw new Error('Leitura da área de transferência indisponível.');const items=await navigator.clipboard.read();let blob=null;for(const item of items){if(item.types.includes('image/png')){blob=await item.getType('image/png');break}}if(!blob||blob.size>5*1024*1024)throw new Error('Copie uma imagem PNG de até 5 MB.');const source=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(new Error('Não foi possível ler a imagem.'));reader.readAsDataURL(blob)});const image=new Image();image.src=source;await image.decode();if(getContext().deliveryId!==id||request!==adsImageRequest)throw new Error('A entrega mudou; cole novamente.');const result=await post('/api/presell/ads-image/save',{deliveryId:id,slot,data:source.split(',')[1]});await showAdsImage(result,id,request,slot)}catch(error){if(getContext().deliveryId===id&&request===adsImageRequest)status.textContent='Não foi possível colar: '+error.message}};}
  const logoSection=document.createElement('div');logoSection.className='presell-modal-image presell-image-tile';
  logoSection.innerHTML='<strong>Logotipo da oferta</strong><label><input type="checkbox" data-no-logo> Esta oferta não tem logotipo</label><div class="presell-asset-preview" data-logo-preview></div><p class="copy-ficha-note" data-logo-status role="status">Nenhum logotipo informado.</p><button type="button" class="copy-ficha-btn" data-logo-paste>Colar logotipo da área de transferência</button> <label class="copy-ficha-btn" style="display:inline-block;cursor:pointer">Escolher arquivo do logotipo<input type="file" data-logo-file accept="image/png,image/jpeg,image/webp,image/svg+xml,.svg" style="position:absolute;width:1px;height:1px;opacity:0"></label>';
  find('.presell-images-row').append(logoSection);
  const noLogo=logoSection.querySelector('[data-no-logo]');
  const noLogoKey=id=>'hub:presell-no-logo:v1:'+encodeURIComponent(versionScope(id));
  noLogo.addEventListener('change',()=>{const id=getContext().deliveryId;if(id)getStorage().setItem(noLogoKey(id),noLogo.checked?'1':'0')});
  function requireLogoDecision(id){if(!id)throw new Error('Selecione uma entrega.');if(!noLogo.checked&&!(brandLogo?.deliveryId===id&&brandLogo.path))throw new Error('Informe o logotipo ou marque que esta oferta não tem logotipo antes de criar a Request FDP.')}
  const imageRow=find('.presell-images-row'),capturePreview=find('[data-agent-capture-preview]'),desktopPanel=imageRow.querySelector('.presell-modal-image');
  const captureHeading=document.createElement('h4');captureHeading.className='presell-images-heading';captureHeading.textContent=getContext().presellType==='robusta'?'Favicon da oferta':'Capturas da página';
  const assetsHeading=document.createElement('h4');assetsHeading.className='presell-images-heading';assetsHeading.textContent=getContext().presellType==='robusta'?'Imagens da Pré-sell robusta':'Imagens do modal';
  const assets=document.createElement('div');assets.className='presell-assets-grid';
  desktopPanel.classList.add('presell-image-tile');desktopPanel.querySelector('strong').textContent=getContext().presellType==='robusta'?'Imagem principal do produto':'Produto · computador — obrigatória';
  const desktopPreview=find('[data-modal-image-preview]');desktopPreview.classList.add('presell-asset-preview');
  const desktopContent=document.createElement('div');desktopContent.className='presell-desktop-image-content';
  const desktopInfo=document.createElement('div');desktopInfo.className='presell-desktop-image-info';
  const desktopDetails=document.createElement('p');desktopDetails.className='copy-ficha-note';desktopDetails.dataset.desktopImageDetails='';desktopDetails.hidden=true;
  const fileLabel=document.createElement('label');fileLabel.className='copy-ficha-btn presell-file-button';fileLabel.textContent='Escolher imagem';const fileInput=document.createElement('input');fileInput.type='file';fileInput.accept='image/png,image/jpeg,image/webp,image/svg+xml,.svg';fileInput.dataset.modalImageFile='';fileLabel.append(fileInput);
  desktopInfo.append(desktopDetails,find('[data-modal-image-paste]'),fileLabel,find('[data-modal-image-status]'),find('[data-modal-original-select]'));
  const imageButtonsStyle=document.createElement('style');imageButtonsStyle.textContent='.presell-images-row .copy-ficha-btn{font-size:12px;line-height:1.3;padding:6px 9px;font-weight:600;box-shadow:none}.presell-images-row .presell-file-button{display:inline-block;cursor:pointer}.presell-images-row .presell-file-button input{position:absolute;width:1px;height:1px;opacity:0}';imageRow.append(imageButtonsStyle);
  desktopContent.append(desktopPreview,desktopInfo);desktopPanel.append(desktopContent);
  assets.append(desktopPanel,mobileImagePanel,logoSection);imageRow.replaceChildren(imageButtonsStyle,captureHeading,capturePreview,adsImagePanel,assetsHeading,assets);
  async function showBrandLogo(result,id,request) {
    const image=new Image();image.alt='Logotipo da oferta';image.src='data:image/png;base64,'+result.data;
    await image.decode();if(getContext().deliveryId!==id||request!==logoRequest)return;
    if(!image.naturalWidth||!image.naturalHeight)throw new Error('Logotipo inválido.');
    image.style.cssText='display:block;max-width:200px;max-height:90px;object-fit:contain;object-position:left center';
    find('[data-logo-preview]').replaceChildren(image);
    brandLogo={deliveryId:id,path:result.path};framing.setLogo(image.src,id);robustHero.setLogo(image.src,id);
    find('[data-logo-status]').textContent='Logotipo salvo para esta entrega.';
  }
  async function loadBrandLogo(id) {
    const request=++logoRequest;brandLogo=null;noLogo.checked=!!id&&getStorage().getItem(noLogoKey(id))==='1';noLogo.disabled=!id;find('[data-logo-preview]').replaceChildren();
    const notice=find('[data-logo-status]');if(!id){notice.textContent='Selecione uma entrega.';return}
    notice.textContent='Carregando logotipo…';
    try{const result=await post('/api/presell/brand-logo/latest',{deliveryId:id});if(getContext().deliveryId!==id||request!==logoRequest)return;if(result.found)await showBrandLogo(result,id,request);else notice.textContent='Nenhum logotipo informado.'}
    catch(error){if(getContext().deliveryId===id&&request===logoRequest)notice.textContent='Não foi possível carregar o logotipo: '+error.message}
  }
  find('[data-logo-paste]').onclick=async()=>{
    const id=getContext().deliveryId,notice=find('[data-logo-status]');if(!id){notice.textContent='Selecione uma entrega.';return}
    const request=++logoRequest;
    try{
      if(!navigator.clipboard?.read)throw new Error('Leitura de imagens indisponível neste navegador.');
      const items=await navigator.clipboard.read();let blob=null,svgText='';
      for(const item of items){
        if(item.types.includes('image/png')){blob=await item.getType('image/png');break}
        if(item.types.includes('image/svg+xml')){blob=await item.getType('image/svg+xml');break}
        if(item.types.includes('text/plain')){const text=await (await item.getType('text/plain')).text();if(/^\s*<svg(?:\s|>)/i.test(text))svgText=text;else if(/^data:image\/svg\+xml(?:;charset=[^;,]+)?(?:;base64)?,/i.test(text)){const comma=text.indexOf(',');svgText=/;base64,/i.test(text.slice(0,comma+1))?atob(text.slice(comma+1)):decodeURIComponent(text.slice(comma+1));}}
      }
      if(!blob&&svgText)blob=new Blob([svgText],{type:'image/svg+xml'});
      if(!blob)throw new Error('Copie uma imagem PNG ou SVG; para arquivo SVG use também Escolher arquivo do logotipo.');
      if(blob.size>5*1024*1024)throw new Error('A imagem excede 5 MB.');
      let data;
      if(blob.type==='image/png'){
        data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(new Error('Não foi possível ler a imagem.'));reader.readAsDataURL(blob)});
      }else{
        const url=URL.createObjectURL(blob);
        try{const image=new Image();image.src=url;await image.decode();const width=image.naturalWidth,height=image.naturalHeight;if(!width||!height||width>8192||height>8192||width*height>16777216)throw new Error('Dimensões da imagem inválidas ou muito grandes.');const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Não foi possível preparar o SVG.');ctx.drawImage(image,0,0);data=canvas.toDataURL('image/png').split(',')[1];}finally{URL.revokeObjectURL(url)}
      }
      if(getContext().deliveryId!==id||request!==logoRequest)throw new Error('A entrega mudou; cole novamente na entrega correta.');
      const result=await post('/api/presell/brand-logo/save',{deliveryId:id,data});noLogo.checked=false;getStorage().setItem(noLogoKey(id),'0');await showBrandLogo(result,id,request);
    }catch(error){if(getContext().deliveryId===id&&request===logoRequest)notice.textContent='Não foi possível colar o logotipo: '+error.message}
  };
  find('[data-logo-file]').onchange=async event=>{
    const input=event.currentTarget,file=input.files?.[0],id=getContext().deliveryId,notice=find('[data-logo-status]');
    if(!file)return;
    if(!id){notice.textContent='Selecione uma entrega.';input.value='';return}
    const request=++logoRequest;notice.textContent='Preparando logotipo…';
    try{
      if(file.size>5*1024*1024)throw new Error('O arquivo excede 5 MB.');
      if(!['image/png','image/jpeg','image/webp','image/svg+xml'].includes(file.type) && !/\.svg$/i.test(file.name))throw new Error('Escolha um arquivo PNG, JPG, WebP ou SVG.');
      const url=URL.createObjectURL(file);
      try{
        const image=new Image();image.src=url;await image.decode();
        const width=image.naturalWidth,height=image.naturalHeight;
        if(!width||!height||width>8192||height>8192||width*height>16777216)throw new Error('Dimensões da imagem inválidas ou muito grandes.');
        const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
        const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Não foi possível preparar a imagem.');
        ctx.drawImage(image,0,0);const data=canvas.toDataURL('image/png').split(',')[1];
        if(getContext().deliveryId!==id||request!==logoRequest)throw new Error('A entrega mudou; selecione o arquivo novamente.');
        const result=await post('/api/presell/brand-logo/save',{deliveryId:id,data});noLogo.checked=false;getStorage().setItem(noLogoKey(id),'0');await showBrandLogo(result,id,request);
      }finally{URL.revokeObjectURL(url)}
    }catch(error){if(getContext().deliveryId===id&&request===logoRequest)notice.textContent='Não foi possível carregar o logotipo: '+error.message}
    finally{input.value=''}
  };
  const normalizationKey=id=>'hub:presell-normalization:v1:'+encodeURIComponent(versionScope(id));
  const normalizedImagesKey=id=>'hub:presell-normalized-images:v1:'+encodeURIComponent(versionScope(id));
  const normalizationPanel=document.createElement('section');
  normalizationPanel.className='copy-ficha-card copy-ficha-body';
  normalizationPanel.innerHTML='<strong>Normalização opcional da imagem</strong><p class="copy-ficha-note">Solicite o preenchimento do cenário para computador, celular ou ambos. Salve primeiro o enquadramento atual.</p><label>Dispositivo <select class="copy-ficha-select" data-normalization-device><option value="mobile">Celular</option><option value="desktop">Computador</option><option value="both">Ambos</option></select></label><div class="copy-ficha-actions"><button type="button" class="copy-ficha-btn" data-normalization-request>Request normalização</button><button type="button" class="copy-ficha-btn" data-normalization-response>Response normalização</button></div><p class="copy-ficha-note" data-normalization-status role="status" aria-live="polite"></p><div class="presell-normalization-images"><div data-normalized-preview></div></div>';
  find('[data-presell-framing]').append(normalizationPanel);if(getContext().presellType==='robusta'){find('[data-presell-framing]').hidden=true;normalizationPanel.hidden=true;const popupStyle=document.createElement('style');popupStyle.textContent='[data-presell-framing] .pfe-screen,[data-presell-framing] .pfe-phone,[data-presell-framing] [data-pfe-faq]{display:none!important}';find('[data-presell-framing]').append(popupStyle)}
  const normalizationNotice=normalizationPanel.querySelector('[data-normalization-status]');
  const faqReferenceBlock=document.createElement('section');faqReferenceBlock.className='presell-modal-image';
  faqReferenceBlock.innerHTML='<strong>Referência dos destaques · FAQ no computador</strong><p class="copy-ficha-note">Opcional: copie uma imagem com informações da oferta e cole aqui. Ela orientará os destaques na área adicional quando o FAQ estiver aberto.</p><button type="button" class="copy-ficha-btn" data-faq-reference-paste>Colar referência da área de transferência</button><p class="copy-ficha-note" data-faq-reference-status role="status" aria-live="polite">Nenhuma referência informada.</p><div data-faq-reference-preview></div>';
  normalizationPanel.querySelector('.presell-normalization-images').append(faqReferenceBlock);
  async function showFaqReference(result,id,request){
    const image=new Image();image.alt='Referência para destaques do FAQ';image.src='data:image/png;base64,'+result.data;await image.decode();
    if(getContext().deliveryId!==id||request!==faqReferenceRequest)return;
    if(!image.naturalWidth||!image.naturalHeight)throw new Error('Imagem inválida.');
    image.style.cssText='display:block;max-width:min(300px,100%);max-height:150px;object-fit:contain;object-position:left center';faqReferenceBlock.querySelector('[data-faq-reference-preview]').replaceChildren(image);
    faqReference={deliveryId:id,path:result.path};faqReferenceBlock.querySelector('[data-faq-reference-status]').textContent='Referência salva para esta entrega.';
  }
  async function loadFaqReference(id){
    const request=++faqReferenceRequest;faqReference=null;faqReferenceBlock.querySelector('[data-faq-reference-preview]').replaceChildren();const notice=faqReferenceBlock.querySelector('[data-faq-reference-status]');
    if(!id){notice.textContent='Selecione uma entrega.';return}
    try{const result=await post('/api/presell/faq-reference/latest',{deliveryId:id});if(getContext().deliveryId!==id||request!==faqReferenceRequest)return;if(result.found)await showFaqReference(result,id,request);else notice.textContent='Nenhuma referência informada.'}
    catch(error){if(getContext().deliveryId===id&&request===faqReferenceRequest)notice.textContent='Não foi possível carregar a referência: '+error.message}
  }
  faqReferenceBlock.querySelector('[data-faq-reference-paste]').onclick=async()=>{
    const id=getContext().deliveryId,notice=faqReferenceBlock.querySelector('[data-faq-reference-status]');if(!id){notice.textContent='Selecione uma entrega.';return}const request=++faqReferenceRequest;
    try{
      if(!navigator.clipboard?.read)throw new Error('Leitura de imagens indisponível neste navegador.');
      const items=await navigator.clipboard.read();let blob=null;for(const item of items){if(item.types.includes('image/png')){blob=await item.getType('image/png');break}}
      if(!blob)throw new Error('Nenhuma imagem PNG encontrada na área de transferência.');if(blob.size>5*1024*1024)throw new Error('A imagem excede 5 MB.');
      const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(new Error('Não foi possível ler a imagem.'));reader.readAsDataURL(blob)});
      if(getContext().deliveryId!==id||request!==faqReferenceRequest)throw new Error('A entrega mudou; cole novamente na entrega correta.');
      const result=await post('/api/presell/faq-reference/save',{deliveryId:id,data});await showFaqReference(result,id,request);
    }catch(error){if(getContext().deliveryId===id&&request===faqReferenceRequest)notice.textContent='Não foi possível colar a referência: '+error.message}
  };
  function renderImageChoices(){
    const host=normalizationPanel.querySelector('[data-normalized-preview]');host.replaceChildren();
    const originalButton=find('[data-modal-original-select]');
    const devices=Object.keys(normalizationCandidates);
    originalButton.disabled=!modalImage || !devices.length;
    const originalSelected=!!modalImage && devices.every(device=>deviceImages[device]?.identity===modalImage.identity);
    originalButton.setAttribute('aria-pressed',String(originalSelected));originalButton.classList.toggle('pfe-saved',originalSelected);
    originalButton.textContent=originalSelected?'Imagem original em uso':'Usar esta imagem na prévia';
    for(const device of devices){
      const candidate=normalizationCandidates[device],box=document.createElement('div'),label=document.createElement('strong'),img=document.createElement('img'),button=document.createElement('button');
      label.textContent='Imagem normalizada · '+(device==='desktop'?'computador':'celular');
      img.src=candidate.src;img.alt=label.textContent;img.style.cssText='display:block;max-width:min(240px,100%);max-height:180px;object-fit:contain;border-radius:8px;margin:8px 0';
      button.type='button';button.className='copy-ficha-btn';const selected=deviceImages[device]?.identity===candidate.identity;
      button.textContent=selected?'Imagem normalizada em uso':'Usar esta imagem na prévia';button.setAttribute('aria-pressed',String(selected));button.classList.toggle('pfe-saved',selected);
      button.onclick=()=>selectPreviewImages([device],true);box.append(label,img,button);host.append(box);
    }
  }
  function selectPreviewImages(devices,normalized){
    const id=getContext().deliveryId;if(!modalImage||modalImage.deliveryId!==id)return;
    try{
      const previous=JSON.parse(getStorage().getItem(normalizedImagesKey(id))||'null');
      if(!previous||previous.baseIdentity!==modalImage.identity||devices.some(device=>!normalizationCandidates[device]))throw new Error('Imagem normalizada não disponível para esta entrega.');
      const record=selectNormalizedPreview(previous,devices,normalized);
      getStorage().setItem(normalizedImagesKey(id),JSON.stringify(record));
      if(devices.includes('mobile'))getStorage().setItem(mobileImagePreference(id),normalized?'normalized':'desktop');
      for(const device of devices){const choice=normalized?normalizationCandidates[device]:modalImage;deviceImages[device]={path:choice.path,identity:choice.identity};framing.setDeviceImage(device,choice.src,id,choice.identity)}
      renderImageChoices();normalizationNotice.textContent='Prévia atualizada. Confira e salve o enquadramento se a imagem mudou.';
    }catch(error){normalizationNotice.textContent=error.message}
  }
  find('[data-modal-original-select]').onclick=()=>selectPreviewImages(Object.keys(normalizationCandidates),false);
  const normalizationTimesKey=id=>'hub:presell-normalization-times:v1:'+encodeURIComponent(versionScope(id));
  function normalizationTimes(id,operation){
    if(!id)return;
    let times;try{times=JSON.parse(getStorage().getItem(normalizationTimesKey(id))||'{}')}catch{times={}}
    if(operation){times[operation]=new Date().toISOString();getStorage().setItem(normalizationTimesKey(id),JSON.stringify(times))}
    for(const [kind,label] of [['request','Request normalização'],['response','Response normalização']]){
      const button=normalizationPanel.querySelector('[data-normalization-'+kind+']');button.replaceChildren(document.createTextNode(label));
      if(times[kind]){const small=document.createElement('small');small.style.cssText='display:block;font-size:10px;font-weight:400;opacity:.7;margin-top:2px';small.textContent=formatarHorarioFdp(times[kind]);button.append(small)}
    }
  }
  function normalizationSnapshot(){
    const context=getContext();return buildNormalizationRequest({deliveryId:context.deliveryId,product:context.product,country:context.country,captureDirectory,brandLogo:brandLogo?.path,faqReference:faqReference?.path,device:normalizationPanel.querySelector('[data-normalization-device]').value,images:deviceImages,framing:framing.getApproved()});
  }
  async function restoreNormalizedImages(id,baseIdentity){
    let saved;try{saved=JSON.parse(getStorage().getItem(normalizedImagesKey(id))||'null')}catch{return}
    if(!saved||saved.baseIdentity!==baseIdentity)return;
    for(const device of ['desktop','mobile']){
      const ref=saved.devices?.[device];if(!ref)continue;
      try{
        const response=await post('/api/presell/normalization-response',{deliveryId:id,exchangeId:ref.exchangeId,responseNumber:ref.responseNumber});
        const image=response.images?.find(item=>item.device===device);
        if(getContext().deliveryId!==id || modalImage?.identity!==baseIdentity)return;
        if(!image || image.identity!==ref.identity || image.path!==ref.path)throw new Error('Imagem normalizada não corresponde ao histórico.');
        const candidate={path:image.path,identity:image.identity,src:'data:image/png;base64,'+image.data};normalizationCandidates[device]=candidate;if(ref.active!==false){deviceImages[device]={path:image.path,identity:image.identity};framing.setDeviceImage(device,candidate.src,id,image.identity,true)}
      }catch(error){normalizationNotice.textContent='Não foi possível carregar a imagem normalizada: '+error.message;return}
    }
  }
  normalizationPanel.querySelector('[data-normalization-request]').onclick=async()=>{
    try{
      const snapshot=normalizationSnapshot(),result=await post('/api/presell/normalization-request',snapshot);
      if(getContext().deliveryId!==snapshot.deliveryId)throw new Error('A entrega mudou durante a solicitação.');
      getStorage().setItem(normalizationKey(snapshot.deliveryId),JSON.stringify({exchangeId:result.exchangeId,snapshot}));
      normalizationTimes(snapshot.deliveryId,'request');
      const message='Processe a Request FDP de normalização da imagem da pré-sell e disponibilize a Response para revisão no Hub. Leia as instruções e os arquivos da solicitação, preserve o produto e não publique.\n\nEntrega: '+snapshot.deliveryId+'\nRequest: '+result.fdpRequestPath;
      try{
        if(!navigator.clipboard?.writeText)throw new Error('Cópia automática indisponível.');
        await navigator.clipboard.writeText(message);
        normalizationNotice.textContent='Request criada e instrução copiada. Cole no chat com Ctrl+V.';
      }catch{
        normalizationNotice.textContent='Request criada, mas não foi possível copiar automaticamente. Copie a instrução abaixo e cole no chat:';
        const fallback=document.createElement('textarea');fallback.readOnly=true;fallback.value=message;fallback.setAttribute('aria-label','Instrução para o agente');fallback.style.cssText='display:block;width:100%;min-height:100px;margin-top:8px';normalizationNotice.append(fallback);
      }
    }catch(error){normalizationNotice.textContent=error.message}
  };
  normalizationPanel.querySelector('[data-normalization-response]').onclick=async()=>{
    const button=normalizationPanel.querySelector('[data-normalization-response]');if(button.disabled)return;button.disabled=true;
    try{
      const id=getContext().deliveryId,saved=JSON.parse(getStorage().getItem(normalizationKey(id))||'null');
      if(!saved)throw new Error('Envie primeiro uma Request de normalização.');
      const current=normalizationSnapshot();
      if(JSON.stringify(saved.snapshot)!==JSON.stringify(current))throw new Error('Imagem, dispositivo ou enquadramento mudou; envie uma nova Request de normalização.');
      const response=await post('/api/presell/normalization-response',{deliveryId:id,exchangeId:saved.exchangeId});
      if(response.situacao!=='concluida'){normalizationTimes(id,'response');normalizationNotice.textContent=(response.resumo||'Normalização pendente.')+' '+(response.pendencias||[]).join('; ');return}
      const items=validateNormalizationResult({...saved.snapshot,exchangeId:saved.exchangeId},response);
      if(getContext().deliveryId!==id || JSON.stringify(normalizationSnapshot())!==JSON.stringify(saved.snapshot))throw new Error('Os dados mudaram durante o recebimento.');
      const prev=JSON.parse(getStorage().getItem(normalizedImagesKey(id))||'null');
      const record=prev?.baseIdentity===modalImage.identity?prev:{baseIdentity:modalImage.identity,devices:{}};
      for(const item of items)record.devices[item.device]={exchangeId:saved.exchangeId,responseNumber:response.fdpNumero,path:item.path,identity:item.identity,active:true};
      getStorage().setItem(normalizedImagesKey(id),JSON.stringify(record));
      for(const item of items){const source=response.images.find(image=>image.device===item.device),candidate={path:item.path,identity:item.identity,src:'data:image/png;base64,'+source.data};normalizationCandidates[item.device]=candidate;deviceImages[item.device]={path:item.path,identity:item.identity};if(item.device==='mobile')getStorage().setItem(mobileImagePreference(id),'normalized');framing.setDeviceImage(item.device,candidate.src,id,item.identity)}renderImageChoices();
      normalizationTimes(id,'response');normalizationNotice.textContent='Imagem recebida. Confira e salve o enquadramento para os dispositivos alterados. '+(response.resumo||'');
    }catch(error){normalizationNotice.textContent=error.message}finally{button.disabled=false}
  };
  async function loadModalImage(deliveryId) {
    modalImage = null; normalizationCandidates={}; deviceImages={}; renderImageChoices(); find('[data-modal-image-preview]').replaceChildren(); find('[data-desktop-image-details]').hidden=true; find('[data-desktop-image-details]').textContent='';
    mobileImagePanel.querySelector('[data-mobile-image-preview]').replaceChildren();mobileImagePanel.querySelector('[data-mobile-image-status]').textContent='Celular usa a imagem do computador.';
    const notice = find('[data-modal-image-status]');
    normalizationTimes(deliveryId); if (!deliveryId) { notice.textContent = 'Selecione uma entrega.'; return; }
    notice.textContent = 'Carregando imagem do modal…';
    try { const result = await post('/api/presell/modal-image/latest', {deliveryId}); if (getContext().deliveryId !== deliveryId) return; if (result.found) await showModalImage(result, deliveryId); else notice.textContent = 'Nenhuma imagem informada para esta entrega.'; }
    catch (error) { if (getContext().deliveryId === deliveryId) notice.textContent = 'Não foi possível carregar a imagem: ' + error.message; }
  }
  async function showModalImage(result, deliveryId) {
    const image = new Image(); image.alt = 'Imagem do produto para o modal'; image.src = 'data:image/png;base64,' + result.data;
    await image.decode(); if (getContext().deliveryId !== deliveryId) return;
    const w = image.naturalWidth, h = image.naturalHeight;
    if (!w || !h) throw new Error('Imagem inválida.');
    image.style.cssText = 'display:block;max-width:240px;max-height:180px;object-fit:contain;border-radius:8px;background:#fff';
    const host = find('[data-modal-image-preview]'); host.replaceChildren(image);
    const info = find('[data-desktop-image-details]'); info.hidden=false; info.textContent = w + ' × ' + h + ' px · ' + (Math.min(w,h) < 400 ? 'Resolução baixa; confira a nitidez.' : 'Confira o enquadramento na prévia.') + ' Arquivo: ' + result.path;
    const imageBytes = await (await fetch(image.src)).arrayBuffer();
    const digest = await crypto.subtle.digest('SHA-256',imageBytes);
    const imageIdentity=Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
    if (getContext().deliveryId !== deliveryId) return;
    modalImage = {deliveryId, path:result.path, identity:imageIdentity, src:image.src}; normalizationCandidates={};
    deviceImages={desktop:{path:result.path,identity:imageIdentity},mobile:{path:result.path,identity:imageIdentity}};
    robustHero.setImage(image.src,deliveryId);
    framing.setImage(image.src,deliveryId,imageIdentity,true); find('[data-modal-image-status]').textContent = 'Imagem salva para esta entrega.';
    await restoreNormalizedImages(deliveryId,imageIdentity);
    const mobile=await post('/api/presell/modal-image/latest',{deliveryId,device:'mobile'}),preference=getStorage().getItem(mobileImagePreference(deliveryId));if(preference==='desktop'){const desktop=normalizationCandidates.desktop?.identity===deviceImages.desktop?.identity?normalizationCandidates.desktop:modalImage;deviceImages.mobile={path:desktop.path,identity:desktop.identity};framing.setDeviceImage('mobile',desktop.src,deliveryId,desktop.identity,true)}else if(mobile.found&&preference!=='normalized')await showMobileImage(mobile,deliveryId);
    if(getContext().deliveryId===deliveryId){framing.reconcileImageApproval();renderImageChoices()}
  }
  find('[data-modal-image-paste]').onclick = async () => {
    const id = getContext().deliveryId, notice = find('[data-modal-image-status]');
    if (!id) { notice.textContent = 'Selecione uma entrega.'; return; }
    try {
      if (!navigator.clipboard?.read) throw new Error('Leitura de imagens indisponível neste navegador.');
      const items = await navigator.clipboard.read(); let blob = null;
      for (const item of items) { const type = item.types.find(t => t === 'image/png'); if (type) { blob = await item.getType(type); break; } }
      if (!blob) throw new Error('Nenhuma imagem PNG encontrada na área de transferência.');
      if (blob.size > 5 * 1024 * 1024) throw new Error('A imagem excede 5 MB.');
      const data = await new Promise((resolve,reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1]); reader.onerror = () => reject(new Error('Não foi possível ler a imagem.')); reader.readAsDataURL(blob); });
      if (getContext().deliveryId !== id) throw new Error('A entrega mudou; cole novamente na entrega correta.');
      const result = await post('/api/presell/modal-image/save', {deliveryId:id,data}); await showModalImage(result,id);
    } catch (error) { notice.textContent = 'Não foi possível colar a imagem: ' + error.message; }
  };

  fileInput.onchange=async event=>{
    const input=event.currentTarget,file=input.files?.[0],id=getContext().deliveryId,notice=find('[data-modal-image-status]');
    if(!file)return;if(!id){notice.textContent='Selecione uma entrega.';input.value='';return}
    try{
      if(file.size>5*1024*1024)throw new Error('O arquivo excede 5 MB.');
      if(!['image/png','image/jpeg','image/webp','image/svg+xml'].includes(file.type)&&!/\.svg$/i.test(file.name))throw new Error('Escolha um arquivo PNG, JPG, WebP ou SVG.');
      const url=URL.createObjectURL(file);
      try{const image=new Image();image.src=url;await image.decode();const w=image.naturalWidth,h=image.naturalHeight;if(!w||!h||w>8192||h>8192||w*h>16777216)throw new Error('Dimensões da imagem inválidas ou muito grandes.');const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Não foi possível preparar a imagem.');ctx.drawImage(image,0,0);const data=canvas.toDataURL('image/png').split(',')[1];if(getContext().deliveryId!==id)throw new Error('A entrega mudou; selecione a imagem novamente.');const result=await post('/api/presell/modal-image/save',{deliveryId:id,data});await showModalImage(result,id)}finally{URL.revokeObjectURL(url)}
    }catch(error){if(getContext().deliveryId===id)notice.textContent='Não foi possível carregar a imagem: '+error.message}finally{input.value=''}
  };
  function showCaptures(result) {
    const host = find('[data-agent-capture-preview]'); const oldChoice = find('[data-favicon-choice]'); if (oldChoice) { if (oldChoice.contains(noFavicon)) firstSummary.append(noFavicon); oldChoice.remove(); } host.replaceChildren();
    const notice = find('[data-agent-capture-status]');
    const faviconChoice = document.createElement('label'); faviconChoice.dataset.faviconChoice='1'; faviconChoice.style.cssText='display:block;margin:4px 0 8px'; faviconChoice.append(noFavicon, document.createTextNode(' Esta página não tem favicon')); host.before(faviconChoice);
    captureFavicon='';if (!result.found && !result.desktop) { notice.textContent = 'Nenhuma captura salva para esta entrega.';firstSummary.querySelector('[data-favicon-state]').textContent='Não encontrado. Capture ou cole o favicon, ou marque que a página não terá favicon.'; }
    if(getContext().presellType!=='robusta') for (const [key, label] of [['desktop','Desktop'], ['mobile','Celular']]) {
      const src = result[key]?.data ? 'data:image/png;base64,' + result[key].data : ''; 
      const group = document.createElement('div'); group.className = 'presell-capture-item';
      const image = document.createElement('img'); if (src) image.src = src; image.alt = 'Captura da oferta: ' + label;
      const preview = document.createElement('div'); preview.className = 'presell-capture-image'; preview.append(image);
      const heading = document.createElement('strong'); heading.textContent = label;
      const button = document.createElement('button'); button.type = 'button'; button.className = 'copy-ficha-btn'; button.textContent = 'Ampliar ' + label;
      button.onclick = () => { const modal = find('[data-capture-dialog]'); const expanded = find('[data-capture-expanded]'); expanded.src = image.src; expanded.alt = image.alt; modal.showModal(); };
      button.disabled = !src; group.append(capturePasteButtons[key], preview, heading, button); host.append(group);
    }
    if (result.favicon?.data && /^image\/(png|jpeg|webp|x-icon|vnd.microsoft.icon|gif|svg\+xml)$/.test(result.favicon.contentType || '')) {
      if(result.directory && /^03\.(png|jpe?g|webp|ico|gif|svg)$/i.test(result.favicon.fileName||''))captureFavicon=result.directory.replace(/[\\/]+$/,'')+'\\'+result.favicon.fileName;
      firstSummary.querySelector('[data-favicon-state]').textContent=captureFavicon?'Favicon capturado e disponível para a Request.':'Favicon sem arquivo disponível; capture novamente.';
      const group = document.createElement('div'); group.className = 'presell-capture-item';
      const image = document.createElement('img'); image.src = 'data:' + result.favicon.contentType + ';base64,' + result.favicon.data; image.alt = 'Favicon da oferta'; image.style.maxWidth = '64px'; image.style.maxHeight = '64px';
      const preview = document.createElement('div'); preview.className = 'presell-capture-image'; preview.append(image);
      const label = document.createElement('strong'); label.textContent = 'Favicon'; group.append(faviconChoice,preview,label); host.append(group);
    } else {
      const group = document.createElement('div'); group.className = 'presell-capture-item';
      firstSummary.querySelector('[data-favicon-state]').textContent='Não encontrado. Capture ou cole o favicon, ou marque que a página não terá favicon.';
      const label = document.createElement('span'); label.textContent = 'Favicon não disponível nesta captura.';
      const button = document.createElement('button'); button.type = 'button'; button.className = 'copy-ficha-btn'; button.textContent = 'Colar favicon da área de transferência';
      const message = document.createElement('span'); message.setAttribute('role', 'status'); message.setAttribute('aria-live', 'polite');
      button.onclick = async () => {
        const id = getContext().deliveryId, directory = result.directory;
        button.disabled = true;
        try {
          if (!navigator.clipboard?.read) throw new Error('Leitura da área de transferência indisponível neste navegador.');
          const items = await navigator.clipboard.read(); let blob = null;
          for (const item of items) { if (item.types.includes('image/png')) { blob = await item.getType('image/png'); break; } }
          if (!blob || blob.size > 5 * 1024 * 1024) throw new Error('Copie uma imagem PNG de até 5 MB.');
          const source = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(new Error('Não foi possível ler a imagem.')); reader.readAsDataURL(blob); });
          const image = new Image(); image.src = source; await image.decode();
          if (!id || getContext().deliveryId !== id || captureDirectory !== directory) throw new Error('A entrega ou captura mudou; tente novamente.');
          const favicon = await post('/api/presell/capture/favicon', { deliveryId: id, directory, data: source.split(',')[1] });
          if (getContext().deliveryId === id && captureDirectory === directory) showCaptures({ ...result, favicon, faviconStatus: 'found' });
        } catch (error) { message.textContent = 'Não foi possível colar o favicon: ' + error.message; button.disabled = false; }
      };
      group.append(faviconChoice, label, button, message); host.append(group);
    }
    if(getContext().presellType!=='robusta')framing.setCaptures(result,getContext().deliveryId);
    captureDirectory = result.directory || ''; notice.textContent = !result.found ? 'Nenhuma captura salva para esta entrega.' : getContext().presellType==='robusta' ? (captureFavicon?'Favicon capturado e salvo.':'Favicon não encontrado. Você pode colar um favicon ou informar que a página não terá favicon.') : 'Capturas salvas em: ' + result.directory;
  }
  async function loadCaptures(deliveryId) {
    captureDirectory = '';captureFavicon='';noFavicon.checked=!!deliveryId&&getStorage().getItem(faviconKey(deliveryId))==='1';noFavicon.disabled=!deliveryId;firstSummary.querySelector('[data-favicon-state]').textContent=deliveryId?'Verificando captura...':'Selecione uma entrega.';
    const notice = find('[data-agent-capture-status]');
    find('[data-agent-capture-preview]').replaceChildren();
    if (!deliveryId) { notice.textContent = 'Selecione uma entrega para consultar as capturas.'; return; }
    notice.textContent = getContext().presellType==='robusta'?'Carregando favicon salvo…':'Carregando capturas salvas…';
    try { const result = await post('/api/presell/capture/latest', { deliveryId }); if (captureDelivery === deliveryId) showCaptures(result); }
    catch (error) { if (captureDelivery === deliveryId) notice.textContent = 'Não foi possível carregar as capturas: ' + error.message; }
  }
 
  function saveSelection(managerId = activeManager) {
    const deliveryId = getContext().deliveryId;
    if (!deliveryId) return;
    const accounts = [...card.querySelectorAll('[data-agent-account]')].map(check => ({ accountId: check.dataset.agentAccount, selected: check.checked, url: card.querySelector(`[data-agent-url="${check.dataset.agentAccount}"]`).value }));
    try { selection = writeAgentSelection(versionScope(deliveryId), { managerId, accounts, sourceDirectory: find('#agent-source').value, platform: find('#agent-platform').value, subdomainPrefix: find('#agent-subdomain').value }, getStorage()); }
    catch (error) { status.textContent = error.message; }
    renderProgress();
  }
  function syncContext() {
    const context = getContext();
    atualizarBotoesFdp(context.deliveryId);
    handoff.hidden = !context.deliveryId;
    const affiliateLink = find('[data-agent-affiliate-link]');
    try {
      const affiliate = new URL(String(context.affiliateUrl || '').trim());
      if (!['http:', 'https:'].includes(affiliate.protocol)) throw new Error('Protocolo inválido');
      affiliateLink.href = affiliate.href; affiliateLink.hidden = false;
    } catch { affiliateLink.removeAttribute('href'); affiliateLink.hidden = true; }
    manager.disabled = !context.deliveryId;
    find('[data-agent-prepare]').disabled = !context.deliveryId || busy;
    find('[data-agent-context]').textContent = context.deliveryId ? `Produto: ${context.product || 'pendente'} · País: ${context.country || 'pendente'} · Link de afiliado: ${context.affiliateUrl || 'não informado'}` : 'Abra esta tela a partir de uma entrega de campanha.';
    if(activeDelivery!==context.deliveryId){restoreSequence++;reviewAttempt=null;for(const selector of ['[data-intro-editor]','[data-product-editor]','[data-ingredients-editor]','[data-review-images-panel]','[data-editors-warning]'])fullPreview.querySelector(selector).hidden=true;heroHost.querySelectorAll('.robust-preview > iframe').forEach(node=>node.remove());heroHost.querySelectorAll('.robust-preview > [hidden]').forEach(node=>node.hidden=false);fullPreview.querySelector('[data-full-preview]').replaceChildren();fullPreview.querySelector('[data-full-mobile]').replaceChildren();fullPreview.querySelector('[data-full-mobile-wrap]').hidden=true;const openPage=fullPreview.querySelector('[data-open-page]');if(openPage.dataset.blobUrl)URL.revokeObjectURL(openPage.dataset.blobUrl);openPage.removeAttribute('href');delete openPage.dataset.blobUrl;openPage.hidden=true;fullPreview.querySelector('[data-preview-status]').textContent='Nenhuma página recebida para esta entrega.'}robustHero.refresh();firstTimes(context.deliveryId||'');
    framing.refresh();
    if (captureDelivery !== (context.deliveryId || '')) { captureDelivery = context.deliveryId || ''; void loadCaptures(captureDelivery); void loadModalImage(captureDelivery); void loadBrandLogo(captureDelivery); void loadFaqReference(captureDelivery); void loadAdsImage(captureDelivery); }
    if (activeDelivery !== context.deliveryId) {
      activeDelivery = context.deliveryId; activeManager = ''; selectedReviewId = ''; refreshPreparationStep(); if(context.presellType==='robusta'&&activeDelivery)void restoreSavedPreview(activeDelivery); 
      selection = { byManager: {} };
      find('#agent-source').value = context.sourceDirectory || '';
      find('#agent-subdomain').value = '';
      find('#agent-platform').value = context.platform || '';
      if (activeDelivery) try { selection = readAgentSelection(versionScope(activeDelivery), getStorage()); } catch (error) { status.textContent = error.message; }
      if (selection.sourceDirectory) find('#agent-source').value = selection.sourceDirectory;
      if (typeof selection.subdomainPrefix === 'string') find('#agent-subdomain').value = selection.subdomainPrefix;
      if (['gurumedia', 'clickbank'].includes(selection.platform)) find('#agent-platform').value = selection.platform;
    }
    const previous = activeManager || selection.managerId || '';
    directory = getDirectory() || { managers: [], accounts: [] };
    manager.replaceChildren(new Option('Selecione uma MCC', ''));
    for (const item of directory.managers || []) if (/^\d{10}$/.test(String(item.customerId || ''))) manager.add(new Option(`${item.name || 'MCC'} · ${item.customerId}`, item.customerId));
    if ([...manager.options].some(option => option.value === previous)) manager.value = previous;
    activeManager = manager.value;
    if (!find('#agent-source').value && context.sourceDirectory) find('#agent-source').value = context.sourceDirectory;
    if (!find('#agent-platform').value && ['gurumedia', 'clickbank'].includes(context.platform)) find('#agent-platform').value = context.platform;
    renderFirstSummary();
  }
  function renderAccounts() {
    const host = find('[data-agent-accounts]'); host.replaceChildren();
    for (const account of (directory.accounts || []).filter(item => String(item.managerCustomerId || '') === manager.value)) {
      const domain = getDomain(account) || '';
      const row = document.createElement('div'); row.className = 'copy-ficha-hpanel-row is-multi';
      const label = document.createElement('label'); label.className = 'copy-ficha-hpanel-choice';
      const saved = (selection.byManager?.[activeManager] || []).find(item => item.accountId === String(account.customerId));
      const name = String(account.name || 'Conta');
      const domainLabel = domain && name.toLowerCase().includes(domain.toLowerCase()) ? '' : ` · ${domain || 'domínio não identificado'}`;
      const check = document.createElement('input'); check.type = 'checkbox'; check.dataset.agentAccount = String(account.customerId); check.checked = saved?.selected === true; check.onchange = () => { fillAccountUrls(); saveSelection(); }; label.append(check, document.createTextNode(` ${name} · ${account.customerId}${domainLabel}`));
      const input = document.createElement('input'); input.className = 'copy-ficha-input'; input.type = 'url'; input.placeholder = domain ? `https://produto.${domain}` : 'Defina o domínio da conta no Hub'; input.dataset.agentUrl = String(account.customerId); input.setAttribute('aria-label', `URL da pré-sell para ${account.name || account.customerId}`);
      input.value = saved?.url || ''; input.oninput = () => saveSelection();
      row.append(label, input); host.append(row);
    }
  }
  function fillAccountUrls() {
    let changed = false;
    const prefix = find('#agent-subdomain').value.trim().toLowerCase();
    if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(prefix)) return;
    for (const check of card.querySelectorAll('[data-agent-account]:checked')) {
      const account = directory.accounts.find(item => String(item.customerId) === check.dataset.agentAccount);
      const domain = account && getDomain(account);
      const input = card.querySelector(`[data-agent-url="${check.dataset.agentAccount}"]`);
      if (!domain || !input) continue;
      const value = `https://${prefix}.${domain}`;
      if (!input.value.trim() || input.value === input.dataset.autoUrl) { changed ||= input.value !== value; input.value = value; input.dataset.autoUrl = value; }
    }
    return changed;
  }
  let trackingFeedback = '', trackingBusy = false, trackingResults = null;
  function renderProgress() {
    const host = find('[data-agent-progress]'); host.replaceChildren();
    const context = getContext();
    if (!context.deliveryId) { host.textContent = 'Selecione uma entrega para acompanhar.'; return; }
    let versions, jobs;
    try {
      versions = orderAgentReviewVersions(listAgentReviews(getStorage()), context.deliveryId, context.presellType);
      jobs = getJobs().filter(job => job.campaignDeliveryId === context.deliveryId && (job.presellType || 'popup') === (context.presellType || 'popup') && job.status !== 'superseded');
    } catch (error) { host.textContent = 'Não foi possível ler o andamento: ' + error.message; return; }
    const current = versions.find(item => item.id === selectedReviewId) || versions.at(-1) || null;
    const job = current ? jobs.find(item => item.id === (current.jobId || current.id)) : null;
    const handoffState = job ? buildGoogleAdsPresellCampaignHandoff(job) : null;
    const ack = job && handoffState?.ok ? readGoogleAdsPresellCampaignHandoffAcknowledgement(job.id, getJobStorage()) : null;
    const sent = !!(ack && ack.fingerprint === handoffState.fingerprint);
    const selectedAccounts = [...card.querySelectorAll('[data-agent-account]:checked')].length;
    manager.classList.toggle('presell-manual-pending', !manager.value);
    find('#agent-subdomain').classList.toggle('presell-manual-pending', !find('#agent-subdomain').value.trim());
    find('[data-agent-accounts]').classList.toggle('presell-accounts-pending', !selectedAccounts);
    const offerReady = !!(context.product && context.affiliateUrl && manager.value && find('#agent-subdomain').value.trim() && selectedAccounts);
    const targetList = Array.isArray(job?.targets) ? job.targets : [];
    const completedTargets = targetList.filter(target => buildGoogleAdsPresellCampaignHandoff({ ...job, targets: [target] }).ok).length;
    const trackingRecord = selection.trackingValidation;
    const trackingSection = handoff.querySelector('#copyPresellCampaignHandoff');
    let trackingControls = trackingSection?.querySelector('[data-presell-tracking-controls]');
    if (trackingSection && !trackingControls) { trackingControls = document.createElement('div'); trackingControls.dataset.presellTrackingControls = ''; trackingControls.className = 'copy-ficha-campaign-handoff-copy'; trackingSection.append(trackingControls); }
    if (trackingControls) {
      trackingControls.replaceChildren();
      if (current && current.id === versions.at(-1)?.id && handoffState?.ok) {
        const verify = document.createElement('button'); verify.type = 'button'; verify.className = 'copy-ficha-btn'; verify.textContent = trackingBusy ? 'Consultando tracking…' : 'Conferir tracking'; verify.disabled = trackingBusy;
        const message = document.createElement('p'); message.className = 'copy-ficha-note'; message.setAttribute('role','status'); message.setAttribute('aria-live','polite'); message.textContent = trackingFeedback;
        const results = document.createElement('div'); results.setAttribute('role','list'); results.setAttribute('aria-label','Resultado por domínio'); results.style.cssText='display:grid;gap:6px;margin:10px 0';
        if (trackingResults?.deliveryId === context.deliveryId && trackingResults.reviewId === current.id) for (const item of trackingResults.entries) {
          const row = document.createElement('div'); row.setAttribute('role','listitem'); row.style.cssText='display:flex;align-items:center;gap:8px';
          const ok = item.views > 0 && item.clicks > 0;
          const icon = document.createElement('span'); icon.textContent = ok ? '✓' : '×'; icon.setAttribute('aria-label', ok ? 'Visita e clique recebidos' : (!item.views && !item.clicks ? 'Visita e clique pendentes' : !item.views ? 'Visita pendente' : 'Clique pendente')); icon.setAttribute('title', icon.getAttribute('aria-label')); icon.style.cssText='display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;border-radius:50%;font-size:16px;font-weight:800;flex:none;color:#fff;background:'+(ok?'#39a869':'#c94e57');
          const domain = document.createElement('span'); domain.textContent = item.hostname; row.append(icon,domain);
          if (!ok) { const link = document.createElement('a'); link.href = hubTestUrl('https://' + item.hostname); link.target = '_blank'; link.rel = 'noopener noreferrer'; link.textContent = 'Abrir página'; link.setAttribute('aria-label', 'Abrir página ' + item.hostname); link.style.cssText = 'color:#72d8ff;text-decoration:underline;text-underline-offset:2px'; row.append(link); }
          results.append(row);
        }
        verify.onclick = async () => {
          const token = readTrackingHubToken().token;
          if (!token) { trackingFeedback = 'Configure o token do Tracking nas configurações do Hub para consultar o coletor.'; renderProgress(); return; }
          const deliveryId = context.deliveryId, reviewId = current.id, targets = JSON.stringify(current.targets), platform = find('#agent-platform').value;
          trackingBusy = true; trackingResults = null; trackingFeedback = 'Consultando visitas e cliques no coletor…'; renderProgress();
          try {
            const end = new Date(), start = new Date(end.getTime() - 364 * 86400000);
            const report = await fetchTrackingClicksReport(token, {startDate:start.toISOString().slice(0,10), endDate:end.toISOString().slice(0,10)}, {platform});
            const latest = orderAgentReviewVersions(listAgentReviews(getStorage()), deliveryId, getContext().presellType).at(-1);
            if (getContext().deliveryId !== deliveryId || latest?.id !== reviewId || JSON.stringify(latest.targets) !== targets || find('#agent-platform').value !== platform || !getJobs().some(item => item.id === (latest.jobId || latest.id) && buildGoogleAdsPresellCampaignHandoff(item).ok)) throw new Error('A entrega, versão ou destinos mudaram durante a consulta. Confira novamente.');
            let checkedTargets = latest.targets;
            if (checkedTargets.some(target => !String(target.productKey || '').trim())) {
              const missing = checkedTargets.filter(target => !String(target.productKey || '').trim());
              const adapters = makeAgentAdapters({confirm:()=>false,queue:()=>null});
              const tracking = await adapters.prepareTracking(missing.map(target => ({enabled:true,accountId:target.accountId,hostname:new URL(target.publicUrl).hostname,productName:latest.product,platform})));
              if (getContext().deliveryId !== deliveryId || orderAgentReviewVersions(listAgentReviews(getStorage()), deliveryId, getContext().presellType).at(-1)?.id !== reviewId || JSON.stringify(latest.targets) !== targets || find('#agent-platform').value !== platform) throw new Error('A entrega, versão ou destinos mudaram durante a consulta. Confira novamente.');
              checkedTargets = recoverTrackingIdentities(checkedTargets, tracking.targets);
            }
            const result = evaluatePresellTracking(checkedTargets, report.rows);
            trackingResults = {deliveryId, reviewId, entries:result.entries};
            trackingFeedback = result.complete ? '' : 'Abra as páginas pendentes e clique no botão da oferta; depois confira novamente.';
            if (result.complete)
            {
              const fresh = readAgentSelection(versionScope(deliveryId), getStorage());
              fresh.trackingValidation = {reviewId, hosts:latest.targets.map(target => String(target.publicUrl || target.hostname || '').replace(/\/$/,'')), verifiedAtUtc:new Date().toISOString(), scope:'page_view_and_outbound_click'};
              getStorage().setItem('hub:presell-agent-selection:v1:' + encodeURIComponent(deliveryId), JSON.stringify(fresh)); selection = fresh;
            }
          } catch (error) { trackingFeedback = 'Não foi possível conferir o tracking: ' + (error.message || 'erro de consulta.'); }
          finally { trackingBusy = false; renderProgress(); root.dispatchEvent(new Event('change', {bubbles:true})); }
        };
        trackingControls.append(verify,results,message);
      }
    }
    const trackingValidated = !!(current && trackingRecord?.reviewId === current.id && Array.isArray(trackingRecord.hosts) && current.targets.length && current.targets.every(target => trackingRecord.hosts.includes(String(target.publicUrl || target.hostname || '').replace(/\/$/, ''))));
    const stages = [
      ['Oferta e contas', offerReady ? 'Concluída' : 'Precisa de atenção', offerReady ? selectedAccounts + ' conta(s) selecionada(s)' : 'Confira oferta, link, MCC, prefixo e contas.'],
      ['Página', !current ? 'Não verificada' : current.status === 'queued' ? 'Concluída' : 'Em andamento', !current ? 'Confira as capturas e como revisar a prévia.' : current.status === 'queued' ? 'Revisão registrada.' : 'Páginas preparadas; revisão pendente.'],
      ['Tracking', trackingValidated ? 'Concluída' : current ? 'Em andamento' : 'Não verificado', trackingValidated ? 'Visitas e cliques comprovados no coletor. Venda e postback ainda não verificados.' : current ? 'Preparado; coleta real ainda não comprovada aqui.' : 'Acesso e configuração ainda não verificados.'],
      ['Hospedagem', !job ? 'Não verificada' : handoffState?.ok ? 'Concluída' : 'Em andamento', !job ? 'Acesso aos destinos ainda não verificado.' : completedTargets + ' de ' + targetList.length + ' destino(s) publicados ou validados manualmente.'],
      ['Campanha', sent ? 'Concluída' : handoffState?.ok ? 'Em andamento' : 'Pendente', sent ? 'Recebida na criação de campanha.' : handoffState?.ok ? 'Pronta para enviar.' : 'Aguardando hospedagem.'],
    ];
    const meta = document.createElement('p'); meta.className = 'presell-progress-version';
    const date = current?.createdAtUtc ? new Date(current.createdAtUtc) : null;
    meta.textContent = current ? (current.id === versions.at(-1)?.id ? 'Versão atual' : 'Versão anterior') + ' · ' + (date && !Number.isNaN(date.valueOf()) ? new Intl.DateTimeFormat('pt-BR', {dateStyle:'short',timeStyle:'short'}).format(date) : 'data indisponível') + ' · ' + current.targets.length + ' conta(s)' : 'Nenhuma versão preparada nesta entrega.';
    host.append(meta);
    const grid = document.createElement('div'); grid.className = 'presell-progress-grid';
    for (const [label, state, detail] of stages) {
      const item = document.createElement('div'); item.className = 'presell-progress-item';
      const title = document.createElement('strong'); title.textContent = label;
      const badge = document.createElement('span'); badge.className = 'presell-progress-state ' + (state === 'Concluída' ? 'is-done' : state === 'Em andamento' || state === 'Precisa de atenção' ? 'is-active' : 'is-pending'); badge.textContent = state;
      const note = document.createElement('small'); note.textContent = detail; item.append(title,badge,note); grid.append(item);
    }
    host.append(grid);
    if (current && handoffState?.ok) {
      const label = document.createElement('label');
      const check = document.createElement('input'); check.type = 'checkbox'; check.checked = trackingValidated;
      check.setAttribute('aria-label', 'Confirmei no coletor visitas e cliques de todas as páginas desta versão');
      check.onchange = () => {
        try {
          const key = 'hub:presell-agent-selection:v1:' + encodeURIComponent(context.deliveryId);
          const fresh = readAgentSelection(versionScope(context.deliveryId), getStorage());
          if (check.checked) fresh.trackingValidation = { reviewId: current.id, hosts: current.targets.map(target => String(target.publicUrl || target.hostname || '').replace(/\/$/, '')), verifiedAtUtc: new Date().toISOString(), scope: 'page_view_and_outbound_click' };
          else delete fresh.trackingValidation;
          getStorage().setItem(key, JSON.stringify(fresh)); selection = fresh; renderProgress();
        } catch (error) { status.textContent = 'Não foi possível salvar a validação: ' + error.message; check.checked = !check.checked; }
      };
      label.append(check, document.createTextNode(' Confirmei no coletor visitas e cliques de todas as páginas desta versão')); host.append(label);
    }
    const next = document.createElement('p'); next.className = 'presell-progress-next';
    next.textContent = !offerReady ? 'Próxima ação: conferir oferta, prefixo e contas.' : !current ? 'Próxima ação: preparar a página e o tracking.' : current.status === 'pending' ? 'Próxima ação: revisar as páginas desta versão.' : !handoffState?.ok ? 'Próxima ação: conferir a hospedagem por conta.' : !trackingValidated ? 'Próxima ação: validar a coleta real do tracking.' : !sent ? 'Próxima ação: enviar para criação de campanha.' : 'Pré-sell pronta; venda e postback aguardam validação real.';
    host.append(next);
    const shortcutTarget = !offerReady ? find('#agent-manager') : !current ? find('[data-agent-prepare]') : current.status === 'pending' ? find('[data-agent-reviews]') : !handoffState?.ok ? handoff.querySelector('#copyPresellDeployTask') : !trackingValidated ? host.querySelector('input[aria-label="Confirmei no coletor visitas e cliques de todas as páginas desta versão"]') : !sent ? handoff.querySelector('#copyPresellCampaignHandoff') : null;
    if (shortcutTarget) {
      const shortcut = document.createElement('button'); shortcut.type = 'button'; shortcut.className = 'copy-ficha-btn'; shortcut.textContent = 'Ir para a próxima ação';
      shortcut.onclick = () => {
        for (let parent = shortcutTarget.parentElement; parent; parent = parent.parentElement) if (parent.tagName === 'DETAILS') parent.open = true;
        shortcutTarget.scrollIntoView({ behavior: 'smooth', block: 'center' });
        if (!shortcutTarget.matches('button, input, select, textarea, a[href]')) shortcutTarget.setAttribute('tabindex', '-1');
        shortcutTarget.focus({ preventScroll: true });
      };
      host.append(shortcut);
    }
    const initial = document.createElement('details');
    initial.className = 'presell-initial-check';
    const initialTitle = document.createElement('summary');
    initialTitle.textContent = 'Ver detalhes da conferência inicial';
    initial.append(initialTitle);
    const selected = [...card.querySelectorAll('[data-agent-account]:checked')];
    const urlsPresent = selected.length > 0 && selected.every(check => {
      const input = card.querySelector(`[data-agent-url="${check.dataset.agentAccount}"]`);
      try { return new URL(input?.value || '').protocol === 'https:'; } catch { return false; }
    });
    const checks = [
      ['Oferta e link', context.product && context.affiliateUrl ? 'Informados' : 'Precisa de atenção', context.product && context.affiliateUrl ? 'Oferta e link de afiliado informados; o acesso à página não foi verificado aqui.' : 'Selecione uma entrega com produto e link de afiliado.'],
      ['Contas e endereços', selected.length && urlsPresent ? 'Informados' : 'Precisa de atenção', selected.length && urlsPresent ? `${selected.length} conta(s) selecionada(s) com endereços informados.` : 'Selecione as contas e informe seus endereços antes de preparar os destinos.'],
      ['Pasta da página-base', find('#agent-source').value.trim() ? 'Informada' : 'Ainda não informada', find('#agent-source').value.trim() ? 'Caminho informado; a acessibilidade não foi verificada nesta conferência.' : 'Informe a pasta após criar a página-base; a análise posterior verifica o caminho.'],
      ['Capturas da oferta', 'Não verificado', 'Confirme as capturas desktop e celular da primeira página aberta pelo link de afiliado.'],
      ['Revisão visual', current?.status === 'queued' ? 'Revisão registrada' : 'Não verificado', current?.status === 'queued' ? 'A revisão desta versão foi registrada.' : 'Confirme como abrir e revisar a prévia em desktop e celular.'],
      ['Hospedagem e tracking', handoffState?.ok && trackingValidated ? 'Validados' : handoffState?.ok ? 'Hospedagem concluída' : 'Não verificado', handoffState?.ok && trackingValidated ? 'Destinos publicados e coleta de visitas e cliques validada.' : handoffState?.ok ? 'Destinos publicados; confira a coleta.' : 'Verifique o acesso aos serviços e valide publicação e coleta nas etapas correspondentes.'],
    ];
    const list = document.createElement('ul');
    for (const [label, state, detail] of checks) {
      const item = document.createElement('li');
      const title = document.createElement('strong'); title.textContent = `${label} — ${state}: `;
      item.append(title, document.createTextNode(detail)); list.append(item);
    }
    initial.append(list);
    const disclaimer = document.createElement('p'); disclaimer.className = 'copy-ficha-note';
    disclaimer.textContent = 'Esta conferência usa os dados disponíveis na tela. Informações presentes não comprovam acesso, publicação nem coleta de eventos.';
    initial.append(disclaimer); host.append(initial);
    if (versions.length > 1) {
      const details = document.createElement('details'); const summary = document.createElement('summary'); summary.textContent = 'Ver versões anteriores'; details.append(summary);
      for (const version of [...versions].reverse()) {
        const button = document.createElement('button'); button.type = 'button'; button.className = 'copy-ficha-btn';
        const when = new Date(version.createdAtUtc); const label = Number.isNaN(when.valueOf()) ? 'Data indisponível' : new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short'}).format(when);
        button.textContent = (version.id === versions.at(-1).id ? 'Atual · ' : 'Anterior · ') + label + ' · ' + version.targets.length + ' conta(s)';
        button.setAttribute('aria-pressed', String(version.id === current?.id)); button.onclick = () => { selectedReviewId = version.id; renderProgress(); }; details.append(button);
        const path = document.createElement('small'); path.textContent = version.targets[0]?.sourceDirectory || 'Pasta indisponível'; details.append(path);
      }
      host.append(details);
    }
  }
  function renderReviews() {
    const host = find('[data-agent-reviews]'); host.replaceChildren();
    const context = getContext();
    renderProgress();
    let records, latestId;
    try { const versions = orderAgentReviewVersions(listAgentReviews(getStorage()), context.deliveryId, context.presellType); latestId = versions.at(-1)?.id; records = [...versions].reverse(); }
    catch (error) { status.textContent = error.message; return; }
    const history = document.createElement('details'); history.className = 'presell-review-history';
    const historyTitle = document.createElement('summary'); historyTitle.textContent = 'Revisões anteriores'; history.append(historyTitle);
    for (const record of records) {
      if (record.id !== latestId) {
        const entry = document.createElement('details');
        const label = document.createElement('summary');
        const date = record.createdAtUtc ? new Date(record.createdAtUtc) : null;
        const when = date && !Number.isNaN(date.valueOf()) ? date.toLocaleString('pt-BR') : 'data indisponível';
        const state = record.status === 'queued' ? 'Revisão confirmada' : record.status === 'pending' ? 'Não confirmada' : 'Situação indisponível';
        label.textContent = `${when} · ${state} · ${record.targets.length} conta(s)`; entry.append(label);
        for (const page of record.targets) {
          const button = document.createElement('button'); button.type = 'button'; button.className = 'copy-ficha-btn'; button.textContent = `Abrir prévia · ${page.accountName || page.accountId}`;
          button.onclick = async () => { try { const result = await post('/api/presell/agent-open', {sourceDirectory:page.sourceDirectory}); status.textContent = result.browserOpened ? 'Prévia anterior aberta no Chrome.' : `${result.browserOpenError || 'Não foi possível abrir a prévia.'} Caminho: ${page.sourceDirectory}\\\\index.html`; } catch(error) { status.textContent = error.message; } };
          entry.append(button);
        }
        history.append(entry); continue;
      }
      if (record.status !== 'pending') continue;
      const section = document.createElement('section'); section.className = 'copy-ficha-card';
      const title = document.createElement('h3'); title.textContent = `Revisão pendente · ${record.product}`; section.append(title);
      const versionInfo = document.createElement('p'); versionInfo.className = 'copy-ficha-note'; versionInfo.textContent = 'Preparada em ' + (record.createdAtUtc ? new Date(record.createdAtUtc).toLocaleString('pt-BR') : 'data indisponível') + ' · Pasta: ' + (record.targets[0]?.sourceDirectory || 'indisponível'); section.append(versionInfo);
      if (record.verificacao) {
        const details=document.createElement('details'), title=document.createElement('summary');title.textContent='Verificação da pré-sell';details.append(title);
        const labels={imagem:'Imagem do produto',preenchimento:'Preenchimento',enquadramento:'Enquadramento',desktop_fechado:'Computador · FAQ fechado',desktop_aberto:'Computador · FAQ aberto',celular_fechado:'Celular · FAQ fechado',celular_aberto:'Celular · FAQ aberto',previa:'Prévia preparada'};
        for(const [key,label] of Object.entries(labels)){const item=record.verificacao[key];if(!item)continue;const line=document.createElement('p');line.className='copy-ficha-note';line.textContent=label+': '+(item.situacao==='concluido'?'concluído':'pendente')+(item.observacao?' · '+item.observacao:'');details.append(line)}section.append(details);
      }
      if (record.resumo) { const summary = document.createElement('p'); summary.className = 'copy-ficha-note'; summary.textContent = `${record.fdpNumero ? 'Response FDP ' + String(record.fdpNumero).padStart(2, '0') + ' · ' : ''}Alterações: ${record.resumo}`; section.append(summary); }
      const note = document.createElement('p'); note.textContent = 'Abra e confira cada página em desktop e celular, inclusive links, condições e tracking. A abertura local não comprova eventos no coletor.'; section.append(note);
      const loadingNote = document.createElement('p'); loadingNote.className = 'copy-ficha-note'; loadingNote.textContent = 'Confira o feedback de carregamento dos links de afiliado no computador e no celular, incluindo o X quando levar à oferta.'; section.append(loadingNote);
      const checks = [];
      const feedback = document.createElement('p'); feedback.className = 'copy-ficha-warning'; feedback.setAttribute('role', 'status'); feedback.setAttribute('aria-live', 'polite'); feedback.hidden = true;
      for (const page of record.targets) {
        const line = document.createElement('p');
        const button = document.createElement('button'); button.type = 'button'; button.className = 'copy-ficha-btn'; button.textContent = `Abrir prévia · ${page.accountName || page.accountId}`;
        button.onclick = async () => { try { const result = await post('/api/presell/agent-open', { sourceDirectory: page.sourceDirectory }); status.textContent = result.browserOpened ? 'Prévia aberta no Chrome.' : `${result.browserOpenError || 'Não foi possível abrir a prévia.'} Caminho: ${page.sourceDirectory}\\index.html`; } catch (error) { status.textContent = error.message; } };
        const label = document.createElement('label'); const check = document.createElement('input'); check.type = 'checkbox'; checks.push({check, page}); check.onchange = () => { if (!feedback.hidden) showReviewPending(); }; label.append(check, document.createTextNode(` Revisei ${page.publicUrl}`));
        line.append(button, document.createTextNode(' '), label); section.append(line);
      }
      function showReviewPending() { const pending = checks.filter(item => !item.check.checked).map(item => item.page.accountName || item.page.accountId); feedback.hidden = !pending.length; feedback.textContent = pending.length ? 'Confirme a revisão das páginas: ' + pending.join(', ') + '.' : ''; return pending.length; }
      const send = document.createElement('button'); send.type = 'button'; send.className = 'copy-ficha-btn primary'; send.textContent = 'Confirmar revisão e preparar hospedagem';
      send.onclick = async () => {
        if (busy) return;
        if (showReviewPending()) return;
        busy = true; send.disabled = true;
        try {
          await post('/api/presell/agent-verify', { pages: record.targets });
          if (record.trackingSetup) {
            const adapters = makeAgentAdapters({confirm:()=>false,queue:()=>null});
            const tracking = await adapters.prepareTracking(record.targets.map(t=>({enabled:true,accountId:t.accountId,hostname:new URL(t.publicUrl).hostname,productName:record.product,platform:record.trackingSetup.platform})));
            if (tracking.targets.some(t=>t.action!=='reuse')) {
              const accepted = await confirmDeployAction(root,'Antes de preparar a hospedagem, o Hub precisa cadastrar as Tracks ausentes para os destinos desta pré-sell.',{title:'Confirmar Tracks',confirmLabel:'Cadastrar Tracks e continuar'});
              if (!accepted) { feedback.hidden=false; feedback.textContent='Cadastro das Tracks cancelado. A revisão permanece disponível.'; return; }
            }
            await tracking.commit();
          }
          const storage = getStorage();
          const job = queueAgentDeployJob(record, { storage: getJobStorage(), makeId: () => record.id });
          await flushJobs();
          markAgentReviewQueued(record.id, job.id, { storage });
          status.textContent = 'Revisão registrada. Confira os destinos antes de publicar.';
          renderReviews(); openDeploy(job.id);
        } catch (error) { feedback.hidden = false; feedback.textContent = error.message || 'Não foi possível confirmar a revisão.'; }
        finally { busy = false; send.disabled = false; }
      };
      section.append(send, feedback); host.append(section);
    }
    if (history.children.length > 1) host.append(history);
  }
  manager.onchange = () => { saveSelection(activeManager); activeManager = manager.value; renderAccounts(); saveSelection(); };
  find('[data-agent-backup]').onclick = () => {
    try {
      const backup = makePresellAgentBackup(getStorage(), getJobs());
      const blob = new Blob([JSON.stringify(backup, null, 2)], {type:'application/json'});
      const url = URL.createObjectURL(blob), link = document.createElement('a');
      link.href = url; link.download = 'hub-presell-backup-' + new Date().toISOString().replace(/[:.]/g,'-') + '.json'; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      status.textContent = 'Backup de revisões, seleções e hospedagens preparado.';
    } catch (error) { status.textContent = 'Backup não gerado: ' + error.message; }
  };
  card.addEventListener('input', event => {
    if (event.target.matches('#agent-source, #agent-platform, #agent-subdomain, #agent-manager, [data-agent-account], [data-agent-url]')) find('[data-agent-plan]').replaceChildren();
    if (event.target.matches('#agent-subdomain')) fillAccountUrls();
    if (event.target.matches('#agent-source, #agent-platform, #agent-subdomain')) saveSelection();
  });
  find('[data-agent-capture]').onclick = async () => {
    const context = getContext();
    const notice = find('[data-agent-capture-status]');
    const button = find('[data-agent-capture]');
    if (!context.deliveryId || !context.affiliateUrl) { notice.textContent = 'Selecione uma entrega com link de afiliado.'; return; }
    button.disabled = true; notice.textContent = context.presellType==='robusta'?'Buscando favicon da oferta…':'Capturando a página da oferta em desktop e celular…';
    try {
      const result = await post('/api/presell/capture', { deliveryId: context.deliveryId, url: context.affiliateUrl });
      if (getContext().deliveryId === context.deliveryId) showCaptures(result);
      else notice.textContent = 'Captura salva para a entrega anterior em: ' + result.directory;
    } catch (error) { notice.textContent = 'Não foi possível capturar e salvar: ' + error.message;  }
    finally { button.disabled = false; }
  };
  const exchangeKey = id => 'hub:presell-exchange:v1:' + encodeURIComponent(versionScope(id));
  function atualizarEstadoDadosFdp(){const id=getContext().deliveryId;let saved;try{saved=id&&JSON.parse(getStorage().getItem(exchangeKey(id))||'null')}catch{return}if(!saved)return;try{const current=exchangeSnapshot();if(!matchesExchangeSnapshot(saved.snapshot,current))find('[data-fdp-state]').textContent='Dados alterados · gere um novo request';else atualizarBotoesFdp(id)}catch{find('[data-fdp-state]').textContent='Dados alterados ou incompletos · gere um novo request'}}
  card.addEventListener('change',()=>queueMicrotask(atualizarEstadoDadosFdp));
  card.addEventListener('input',()=>queueMicrotask(atualizarEstadoDadosFdp));
  function atualizarBotoesFdp(id){const times=lerHorariosFdp(getStorage(),versionScope(id));for(const [selector,label,value] of [['[data-exchange-export]','Request FDP',times.request],['[data-exchange-import]','Response FDP',times.response]]){const button=find(selector);button.replaceChildren(document.createTextNode(label));if(value){const small=document.createElement('small');small.style.cssText='display:block;font-size:10px;font-weight:400;opacity:.7;margin-top:2px';small.textContent=formatarHorarioFdp(value);button.append(small)}}const last=id?getStorage().getItem('hub:fdp:estado:v1:'+encodeURIComponent(versionScope(id))):null;find('[data-fdp-state]').textContent=!times.request?'Não enviado':times.response && times.response>=times.request?(last==='atencao'?'Precisa de atenção':'Recebida para revisão'):'Aguardando agente'}
  function exchangeSnapshot() {
    const context=getContext();
    const accounts=[...card.querySelectorAll('[data-agent-account]:checked')].map(check=>{
      const account=directory.accounts.find(item=>String(item.customerId)===check.dataset.agentAccount);
      return {accountId:account.customerId,accountName:account.name,hpanelDomain:getDomain(account),publicUrl:card.querySelector(`[data-agent-url="${account.customerId}"]`).value,productKey:normalizeTrackingProductKey(buildTrackingProductLabel(context.product,account.customerId))};
    });
    const snapshot=buildExchangeSnapshot({deliveryId:context.deliveryId,presellType:context.presellType,product:context.product,country:context.country,affiliateUrl:context.affiliateUrl,platform:find('#agent-platform').value,managerId:manager.value,framing:framing.getApproved(),accounts,assets:{captureDirectory,productImage:deviceImages.desktop?.path||modalImage?.path,brandLogo:noLogo.checked?'':brandLogo?.path,faqReference:faqReference?.path,...(deviceImages.desktop?.identity!==deviceImages.mobile?.identity?{productImages:{desktop:deviceImages.desktop?.path,mobile:deviceImages.mobile?.path}}:{})},subdomainPrefix:find('#agent-subdomain').value,sourceDirectory:find('#agent-source').value,logoSizes:framing.getLogoSizes()});
    if(context.presellType==='robusta'){const referenceUrl=firstReference.value.trim();if(referenceUrl){let u;try{u=new URL(referenceUrl)}catch{throw Error('Informe uma URL válida para a página adicional.')}if(!['http:','https:'].includes(u.protocol)||u.username||u.password)throw Error('Informe uma URL HTTP ou HTTPS sem credenciais.')}const dtcUrl=firstDtc.value.trim();if(dtcUrl){let u;try{u=new URL(dtcUrl)}catch{throw Error('Informe uma URL válida para a DTC.')}if(!['http:','https:'].includes(u.protocol)||u.username||u.password)throw Error('Informe uma URL HTTP ou HTTPS sem credenciais para a DTC.')}snapshot.dtcUrl=dtcUrl;snapshot.additionalReferenceUrl=referenceUrl;snapshot.deviceTarget='computador, tablet e celular';snapshot.reference='MemoHoney, modelo visual da prévia robusta';snapshot.instructions=['Prepare a Pré-sell robusta completa em uma página-base local para revisão, seguindo a skill pagina-robusta e as skills de copy fornecidas pelo usuário. Pesquise a DTC em dados.dtcUrl para verificar garantia, prazos e condições; consulte também o link de afiliado e a página adicional em dados.additionalReferenceUrl, quando presentes. Preserve os textos informados, gere os demais a partir de fatos verificados e registre pendências sem inventar alegações. Atenda computador, tablet e celular. Não publique.', 'Prepare uma página-base local para revisão; preserve arquivos, links de afiliado, parâmetros e tracking. Não publique.','Adapte identidade e conteúdo aos dados confirmados da oferta; preserve os originais.'];snapshot.robustHero=robustHero.getValue();snapshot.robustLayout={version:1,css:robustHeroCss,desktopMarkup:robustHeroMarkup('desktop'),mobileMarkup:robustHeroMarkup('mobile'),secondFold:{css:secondFoldCss,desktopMarkup:secondFoldMarkup('desktop'),mobileMarkup:secondFoldMarkup('mobile')}};snapshot.instructions.push('A primeira e a segunda dobra devem seguir fielmente os modelos capturados em dados.robustLayout (CSS e marcações desktop e mobile), usando os valores reais de dados.robustHero e as imagens de dados.assets. Remova molduras, controles de zoom e outros elementos exclusivos do editor; adapte a implementação para a página responsiva e mantenha o link de afiliado e tracking. Exemplos vazios não são conteúdo aprovado.');snapshot.assets.robustTrustBadges='src/copy-ficha/robust-trust-badges.png';snapshot.instructions.push('Use a prévia da primeira dobra como modelo do cabeçalho da página robusta: logotipo da oferta à esquerda (dados.assets.brandLogo), três etapas usando dados.robustHero.headerStep1, headerStep2 e headerStep3, e chamada usando dados.robustHero.cta. Use dados.robustHero.pricePrefix, price e priceUnit com tamanhos pequeno, grande e pequeno; no botão use cta como texto principal e ctaNote como texto menor. Use na primeira dobra a organização da prévia: aviso em selo, título em destaque condensado, descrição, avaliações, preços, botão destacado, selos e informações de garantia e frete, com imagem do produto ao lado no computador e layout adaptado ao celular. Preserve os textos e imagens informados e confirme alegações antes do uso. Adapte a organização ao celular e aplique ao logotipo os percentuais dados.robustHero.logoZoomDesktop e logoZoomMobile (padrão 100%). Textos de exemplo da prévia não são conteúdo aprovado.');snapshot.instructions.push('Para a Pré-sell robusta, use os textos de dados.robustHero e a faixa de selos em dados.assets.robustTrustBadges como referência. Inclua apenas alegações e selos comprovados para esta oferta; preserve a imagem original e copie os arquivos necessários para a página.');snapshot.instructions=['Use exatamente a página-base aprovada indicada em dados.sourceDirectory. Preserve HTML, textos aprovados, imagens, links e parâmetros; não redesenhe a página a partir de dados.robustLayout ou exemplos do editor.', 'Prepare uma cópia local por conta e destino seguindo scripts/presell-exchange-prepare.ps1. Inclua o tracking previsto no fluxo, sem publicar nem modificar a página-base. Verifique as identidades, arquivos e pendências da entrega.'];}
    snapshot.assets.semLogotipo=noLogo.checked;
    return snapshot;
  }
  find('[data-exchange-export]').onclick=async()=>{
    const notice=find('[data-exchange-status]');
    try { requireLogoDecision(getContext().deliveryId); if(!captureFavicon&&!noFavicon.checked) throw new Error('Cole o favicon ou marque que esta página não tem favicon antes de criar a Request FDP.'); await verifyRobustBase(getContext()); if(!find('#agent-subdomain').value.trim()) throw new Error('Informe o prefixo do subdomínio antes de enviar o Request FDP.'); const current=exchangeSnapshot(), snapshot={...current,ultimaResponse:lerUltimaResponseFdp(getStorage(),versionScope(current.deliveryId),listAgentReviews(getStorage()).filter(review=>(review.presellType||'popup')===(getContext().presellType||'popup')))}, result=await post('/api/presell/exchange-context',snapshot); if(getContext().deliveryId!==snapshot.deliveryId)throw new Error('A entrega mudou durante a gravação.'); getStorage().setItem(exchangeKey(snapshot.deliveryId),JSON.stringify({exchangeId:result.exchangeId,snapshot})); const task=await post('/api/agent-tasks/create',{tipo:'criar_presell',id_entrega:snapshot.deliveryId,instrucoes:'Prepare a pré-sell para revisão no Hub usando os dados desta solicitação. Preserve arquivos, enquadramento, links e tracking. Não publique. Use o contexto vinculado e scripts/presell-exchange-prepare.ps1. Registre também a resposta da tarefa global conforme docs/comunicacao-hub-agentes.md; o usuário recebe as páginas pelo botão Response FDP.',dados:{...snapshot,trocaPresell:{exchangeId:result.exchangeId,contextPath:result.path,fdpRequestPath:result.fdpRequestPath}}});registerAgentTask(getStorage(),task.solicitacao);registrarHorarioFdp(getStorage(),versionScope(snapshot.deliveryId),'request');atualizarBotoesFdp(snapshot.deliveryId);
      const message=buildPresellRequestInstruction({deliveryId:snapshot.deliveryId,requestPath:result.fdpRequestPath});
      const copied=await copyPresellRequestInstruction(message,navigator.clipboard?.writeText?.bind(navigator.clipboard));
      if(copied){notice.textContent='Request criada e instrução copiada. Cole no chat com Ctrl+V.'}
      else{notice.textContent='Request criada, mas não foi possível copiar automaticamente. Copie a instrução abaixo e cole no chat:';const fallback=document.createElement('textarea');fallback.readOnly=true;fallback.value=message;fallback.setAttribute('aria-label','Instrução para criar a pré-sell');fallback.style.cssText='display:block;width:100%;min-height:100px;margin-top:8px';notice.append(fallback)}
    }
    catch(error){notice.textContent=error.message}
  };
  find('[data-exchange-import]').onclick=async()=>{
    const notice=find('[data-exchange-status]'),button=find('[data-exchange-import]');if(busy)return;busy=true;button.disabled=true;button.setAttribute('aria-busy','true');button.classList.add('is-loading');
    try {
      const current=exchangeSnapshot(), saved=JSON.parse(getStorage().getItem(exchangeKey(current.deliveryId))||'null');
      if(!saved || !matchesExchangeSnapshot(saved.snapshot,current)){find('[data-fdp-state]').textContent='Dados alterados · gere um novo request';throw new Error('Os dados mudaram; gere novamente o Request FDP.');}
      const result=await post('/api/presell/exchange-result',{deliveryId:current.deliveryId,exchangeId:saved.exchangeId});
      if(result.situacao && result.situacao!=='concluida'){if(registrarAtencaoFdp(getStorage(),versionScope(current.deliveryId),result)){registrarUltimaResponseFdp(getStorage(),versionScope(current.deliveryId),result);getStorage().setItem('hub:fdp:estado:v1:'+encodeURIComponent(versionScope(current.deliveryId)),'atencao');registrarHorarioFdp(getStorage(),versionScope(current.deliveryId),'response');atualizarBotoesFdp(current.deliveryId)}find('[data-fdp-state]').textContent='Precisa de atenção';notice.textContent=`${result.situacao}: ${result.resumo || 'Precisa de atenção.'} ${(result.pendencias||[]).join('; ')}`;return}
      const review=validateExchangeResult(saved.snapshot,result);
      if (!current.sourceDirectory && typeof result.sourceDirectory === 'string' && result.sourceDirectory.trim()) {
        find('#agent-source').value = result.sourceDirectory.trim();
        current.sourceDirectory = result.sourceDirectory.trim();
        saved.snapshot.sourceDirectory = current.sourceDirectory;
        getStorage().setItem(exchangeKey(current.deliveryId), JSON.stringify(saved));
        saveSelection(activeManager);
      }
      const reviewId=result.fdpNumero?`${saved.exchangeId}-fdp-${result.fdpNumero}`:saved.exchangeId;
      const existing=listAgentReviews(getStorage()).find(record=>record.id===reviewId);
      if(existing){if(existing.campaignDeliveryId!==current.deliveryId || JSON.stringify(existing.targets)!==JSON.stringify(review.targets))throw new Error('Esta troca já está associada a uma revisão diferente.');addAgentReviewSummary(reviewId,result.resumo,result.fdpNumero,{storage:getStorage()});if(result.fdpNumero)registrarUltimaResponseFdp(getStorage(),versionScope(current.deliveryId),result);notice.textContent='Esta versão já foi recebida para revisão.';renderReviews();return}
      await post('/api/presell/exchange-verify',{snapshot:current,pages:review.targets});
      if(JSON.stringify(exchangeSnapshot())!==JSON.stringify(current))throw new Error('Os dados mudaram durante a verificação.');
      saveAgentReview({...review,presellType:getContext().presellType,resumo:result.resumo,fdpNumero:result.fdpNumero,trackingSetup:{platform:current.platform}},{storage:getStorage(),makeId:()=>reviewId});if(result.fdpNumero)registrarUltimaResponseFdp(getStorage(),versionScope(current.deliveryId),result);getStorage().setItem('hub:fdp:estado:v1:'+encodeURIComponent(versionScope(current.deliveryId)),'revisao');registrarHorarioFdp(getStorage(),versionScope(current.deliveryId),'response');atualizarBotoesFdp(current.deliveryId);selectedReviewId='';renderReviews();notice.textContent='Versão recebida. Abra as prévias para revisão.';
    }catch(error){notice.textContent=error.message}finally{busy=false;button.disabled=false;button.removeAttribute('aria-busy');button.classList.remove('is-loading')}
  };
  find('[data-agent-analyze]').onclick = async () => {
    if (busy) return;
    const context = getContext();
    const host = find('[data-agent-plan]');
    host.replaceChildren();
    const targets = [...card.querySelectorAll('[data-agent-account]:checked')].map(check => {
      const account = directory.accounts.find(item => String(item.customerId) === check.dataset.agentAccount);
      return { accountId: account.customerId, accountName: account.name, hpanelDomain: getDomain(account), hostname: card.querySelector(`[data-agent-url="${account.customerId}"]`).value, platform: find('#agent-platform').value };
    });
    if (!context.deliveryId || !context.product || !find('#agent-source').value.trim() || !targets.length) { status.textContent = 'Selecione a entrega e ao menos uma conta e informe a pasta da página-base.'; return; }
    if (!context.affiliateUrl || !find('#agent-platform').value) { status.textContent = 'Confirme o link de afiliado e selecione a plataforma antes de analisar.'; return; }
    busy = true; find('[data-agent-analyze]').disabled = true; status.textContent = 'Analisando página e destinos…';
    try {
      await verifyRobustBase(context);const adapters = makeAgentAdapters({ confirm: () => false, queue: () => null });
      const selectedFraming=getContext().presellType==='robusta'?null:framing.getApproved(); if(getContext().presellType!=='robusta'&&!selectedFraming) throw new Error('Revise e salve o enquadramento antes de analisar.');
      const plan = await adapters.preflight({ product: context.product, deliveryId: context.deliveryId, sourceDirectory: find('#agent-source').value.trim(), affiliateUrl: context.affiliateUrl, targets, framing:selectedFraming, presellType:context.presellType });
      if (plan.ready !== true || !Array.isArray(plan.targets) || plan.targets.length !== targets.length) throw new Error(plan.error || 'A análise dos destinos ficou incompleta.');
      const intro = document.createElement('p'); intro.textContent = 'Página e destinos aprovados para preparação. Nenhum arquivo ou Track foi criado.'; host.append(intro);
      for (const target of plan.targets) { const line = document.createElement('p'); line.textContent = `${target.accountName || target.accountId} · ${target.publicUrl} · pasta prevista: ${target.destination}`; host.append(line); }
      status.textContent = 'Análise concluída. Confira os destinos antes de preparar as páginas.';
    } catch (error) { status.textContent = error.message; }
    finally { busy = false; find('[data-agent-analyze]').disabled = false; }
  };
  find('[data-agent-prepare]').onclick = async () => {
    if (busy) return;
    const context = getContext();
    const targets = [...card.querySelectorAll('[data-agent-account]:checked')].map(check => {
      const account = directory.accounts.find(item => String(item.customerId) === check.dataset.agentAccount);
      return { accountId: account.customerId, accountName: account.name, hpanelDomain: getDomain(account), hostname: card.querySelector(`[data-agent-url="${account.customerId}"]`).value, platform: find('#agent-platform').value };
    });
    if (!context.deliveryId || !String(context.product || '').trim()) { status.textContent = 'Selecione uma entrega com produto antes de preparar.'; return; }
    if (!String(context.affiliateUrl || '').trim()) { status.textContent = 'Confirme o link de afiliado na entrega antes de preparar.'; return; }
    if (context.presellType!=='robusta' && (!modalImage || modalImage.deliveryId !== context.deliveryId)) { status.textContent = 'Cole a imagem do produto no modal antes de preparar.'; find('[data-modal-image-paste]').focus(); return; }
    if (!find('#agent-source').value.trim()) { status.textContent = 'Informe a pasta da página-base antes de preparar.'; return; }
    if (!find('#agent-platform').value) { status.textContent = 'Selecione a plataforma antes de preparar.'; return; }
    busy = true; find('[data-agent-prepare]').disabled = true; status.textContent = 'Analisando página e Tracks…';
    try {
      await verifyRobustBase(context);const preparingBase=context.presellType==='robusta'?savedRobustBase(context.deliveryId):null;const adapters = makeAgentAdapters({
        confirm: ({ tracking }) => confirmDeployAction(root, `Preparar ${tracking.length} página(s)?\n\n${tracking.map(item => `${item.hostname} · ${item.action === 'reuse' ? 'reutilizar Track' : 'cadastrar Track'}`).join('\n')}\n\nA página-base será preservada; a publicação será uma etapa separada.`, { title: 'Confirmar preparação de páginas', confirmLabel: 'Preparar páginas e tracking' }),
        queue: input => saveAgentReview({...input,presellType:context.presellType}, { storage: getStorage() }),
      });
      const selectedFraming=getContext().presellType==='robusta'?null:framing.getApproved(); if(getContext().presellType!=='robusta'&&!selectedFraming) throw new Error('Revise e salve o enquadramento antes de preparar.');
      const result = await prepareAgentWorkflow({ product: context.product, deliveryId: context.deliveryId, presellType: context.presellType, sourceDirectory: find('#agent-source').value, affiliateUrl: context.affiliateUrl, targets, framing:selectedFraming }, adapters);
      status.textContent = result.cancelled ? 'Preparação cancelada.' : 'Páginas preparadas. Abra cada prévia e registre sua revisão.';
      if (!result.cancelled) { selectedReviewId = ''; if(context.presellType==='robusta'){const base=savedRobustBase(context.deliveryId);if(base&&preparingBase&&base.id_tarefa===preparingBase.id_tarefa&&base.tentativa===preparingBase.tentativa&&base.fingerprint===preparingBase.fingerprint)getStorage().setItem(preparedBaseKey(context.deliveryId),JSON.stringify({id_tarefa:base.id_tarefa,tentativa:base.tentativa,fingerprint:base.fingerprint}));refreshPreparationStep()} }
      renderReviews();
    } catch (error) {
      const tracks = Array.isArray(error.completedTracks) ? ` Tracks confirmadas: ${error.completedTracks.length}.` : '';
      const pages = Array.isArray(error.pages) && error.pages.length ? ` Pastas criadas: ${error.pages.map(page => page.sourceDirectory).join(', ')}.` : '';
      status.textContent = error.message + tracks + pages;
    } finally { busy = false; find('[data-agent-prepare]').disabled = !getContext().deliveryId; }
  };
  globalThis.addEventListener?.('hub:presell-deploy-jobs-updated', renderProgress);
  globalThis.addEventListener?.('focus', renderProgress);
  syncContext(); renderAccounts(); if(fillAccountUrls()) saveSelection(); renderReviews(); void refreshDeliveries();
  return { refresh() { syncContext(); renderAccounts(); renderReviews(); void refreshDeliveries(); } };
}








