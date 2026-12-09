import * as Domain from './billing-domain.mjs?v=15';
import * as Storage from './billing-storage.mjs?v=21';
import { isManualBillingConsolidationPending, markManualBillingConsolidationPending, requestManualBillingConsolidation, subscribeBillingSync } from './billing-sync.mjs?v=1';

const mounted = new WeakSet();
let chartRenderSequence = 0;
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const today = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};
const displayDate = value => Domain.formatBrazilianDate(value);
const money = (value, currency, complete = true) => value == null ? '—' : `${new Intl.NumberFormat('pt-BR', { style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)}${complete ? '' : ' *'}`;
const parseAmount = value => {
  const text = String(value ?? '').trim().replace(/\s/g, '');
  if (!text) return null;
  const normalized = text.includes(',') ? text.replace(/\./g, '').replace(',', '.') : text;
  const number = Number(normalized);
  if (!Number.isFinite(number) || number < 0) throw new Error('Informe um valor válido igual ou maior que zero.');
  return number;
};

export async function mount({ root, toast = () => {}, onUpdateManualSale = null, onLinkManualSaleToMcc = null, onLinkGuruMediaSaleToMcc = null, onUnlinkGuruMediaSaleFromMcc = null, onCancelSale = null, getManualMccMatchCandidates = () => [], getGuruMediaMccMatchCandidates = () => [], onUpdateMccConversionValues = null, onManualSaleSaved = null, getManualSaleEditData = null, getCampaigns = () => [], inferPlatformFromCampaignName = null, exchangeRate = null, exchangeRateQuote = null }) {
  if (!root) return;
  root.__updateManualSale = onUpdateManualSale;
  root.__linkManualSaleToMcc = onLinkManualSaleToMcc;
  root.__linkGuruMediaSaleToMcc = onLinkGuruMediaSaleToMcc;
  root.__unlinkGuruMediaSaleFromMcc = onUnlinkGuruMediaSaleFromMcc;
  root.__cancelSale = onCancelSale;
  root.__getManualMccMatchCandidates = getManualMccMatchCandidates;
  root.__getGuruMediaMccMatchCandidates = getGuruMediaMccMatchCandidates;
  root.__updateMccConversionValues = onUpdateMccConversionValues;
  root.__onManualSaleSaved = onManualSaleSaved;
  root.__getManualSaleEditData = getManualSaleEditData;
  root.__getBillingCampaigns = getCampaigns;
  root.__inferBillingCampaignPlatform = inferPlatformFromCampaignName;
  root.__billingExchangeRate = Number.isFinite(Number(exchangeRate)) && Number(exchangeRate) > 0 ? Number(exchangeRate) : null;
  root.__billingExchangeRateQuote = exchangeRateQuote;
  root.__setBillingExchangeRate = (rate, quote) => {
    const parsedRate = Number(rate);
    root.__billingExchangeRate = Number.isFinite(parsedRate) && parsedRate > 0 ? parsedRate : null;
    root.__billingExchangeRateQuote = quote || null;
    if (root.__billing) {
      renderTable(root);
      void renderMonthlyChart(root);
    }
  };
  if (!mounted.has(root)) {
    root.innerHTML = markup();
    bind(root, toast);
    mounted.add(root);
  }
  const status = root.querySelector('#billingLoadStatus');
  updateOverviewConsolidationButton(root);
  status.textContent = 'Abrindo o histórico financeiro local…';
  try {
    const counts = await Storage.countBillingData();
    status.textContent = counts.sales ? 'Histórico financeiro deste navegador.' : 'Nenhum lançamento salvo neste navegador.';
    await syncLegacyCleanupButton(root, toast);
    await refresh(root);
  } catch (error) {
    status.textContent = `Não foi possível abrir o Faturamento: ${error.message}`;
    status.classList.add('billing-error');
  }
}

function markup() {
  return `<div class="billing-root">
    <div class="billing-toolbar">
      <div class="billing-mode" role="group" aria-label="Referência temporal"><button type="button" data-billing-mode="competence" class="active">Competência</button><button type="button" data-billing-mode="cash">Caixa</button></div>
      <div class="billing-presets" role="group" aria-label="Período"><button type="button" data-billing-period="today">Hoje</button><button type="button" data-billing-period="last7">Últimos 7 dias</button><button type="button" data-billing-period="current">Mês atual</button><button type="button" data-billing-period="previous">Mês anterior</button></div>
      <div class="billing-month-navigation hub-month-navigation" role="group" aria-label="Navegar entre meses registrados"><button class="btn hub-month-arrow" type="button" data-billing-month-nav="previous" aria-label="Mês anterior" title="Mês anterior" disabled><span aria-hidden="true">‹</span></button><span id="billingMonthLabel" class="hub-month-label" aria-live="polite"></span><button class="btn hub-month-arrow" type="button" data-billing-month-nav="next" aria-label="Próximo mês" title="Próximo mês" disabled><span aria-hidden="true">›</span></button></div>
      <div class="billing-custom-period"><label>De <input type="text" id="billingStart" inputmode="numeric" placeholder="dd/mm/aaaa" aria-label="Data inicial"></label><label>Até <input type="text" id="billingEnd" inputmode="numeric" placeholder="dd/mm/aaaa" aria-label="Data final"></label><button class="btn" type="button" id="billingApplyPeriod">Aplicar</button></div>
      <button class="btn billing-consolidate-button hidden" type="button" id="billingOverviewConsolidate" title="Atualiza os dados derivados do Faturamento na Visão Geral">Consolidar na Visão Geral</button>
      <button class="btn primary" type="button" id="billingNewSale">Adicionar venda</button>
    </div>
    <div id="billingLoadStatus" class="billing-load-status" role="status" aria-live="polite"></div>
    <div class="billing-notice">Os valores originais em R$ e US$ permanecem separados. No gráfico mensal e na coluna Valor R$ das vendas, quando R$ estiver ausente, US$ é convertido pela cotação operacional atual; na tabela, o equivalente aparece com * e não altera o lançamento. As duas moedas nunca são somadas. Linhas MCC mostram o valor de conversão atribuído, não um recebimento confirmado. Pagamentos sem data não entram em Caixa.</div>
    <div id="billingKpis" class="billing-kpis"></div>
    <div class="billing-filters">
      <label>Plataforma<select id="billingPlatform" class="search hub-table-filter"><option value="all">Todas</option></select></label>
      <label>Produto<select id="billingProduct" class="search hub-table-filter"><option value="all">Todos</option></select></label>
      <label>Conta<select id="billingAccount" class="search hub-table-filter"><option value="all">Todas</option></select></label>
      <label>Status de pagamento<select id="billingStatus" class="search hub-table-filter"><option value="all">Todos</option><option value="paid">Pagamento recebido</option><option value="issued">Pagamento emitido</option><option value="partially_paid">Parcialmente paga</option><option value="pending">Pendente</option><option value="unknown">Não informado</option></select></label>
      <label>Registro<select id="billingRecordState" class="search hub-table-filter"><option value="active">Ativos</option><option value="cancelled">Cancelados</option><option value="all">Todos</option></select></label>
      <label class="billing-search">Buscar<input id="billingSearch" class="search hub-search-filter hub-search-filter--fill" type="search" placeholder="Produto, conta, plataforma…"></label>
    </div>
    <section class="card panel billing-aggregate-panel"><div class="panel-head"><div><h2 id="billingAggregateTitle">Faturamento por mês</h2><p>Totais do recorte e filtros selecionados.</p></div><div class="panel-controls"><label>Agregar por <select id="billingDimension" class="search hub-table-filter" style="width:auto"><option value="month">Mês</option><option value="product">Produto</option><option value="platform">Plataforma</option><option value="account">Conta</option></select></label></div></div><div class="billing-table-wrap"><table class="hub-table-layout"><thead id="billingAggregateHead"></thead><tbody id="billingAggregateBody"></tbody></table></div></section>
    <section class="card panel billing-detail-panel"><div class="panel-head"><div><h2 id="billingDetailTitle">Vendas por competência</h2><p id="billingCaption"></p></div><span id="billingCount" class="tag"></span></div><div class="billing-table-wrap"><table><thead id="billingSalesHead"></thead><tbody id="billingSalesBody"></tbody></table></div><div class="billing-pagination"><span id="billingPageSummary"></span><div><button id="billingPreviousPage" class="btn" type="button">Anterior</button><button id="billingNextPage" class="btn" type="button">Próxima</button><select id="billingPageSize" class="search" aria-label="Linhas por página"><option>25</option><option selected>50</option><option>100</option></select></div></div></section>
    <section class="card panel billing-monthly-chart-panel" aria-labelledby="billingMonthlyChartTitle"><div class="panel-head"><div><h2 id="billingMonthlyChartTitle">Faturamento mensal (R$)</h2><p id="billingMonthlyChartCaption">Últimos 12 meses · o gráfico não herda os filtros da tabela.</p></div><button class="btn billing-legacy-cleanup hidden" id="billingLegacyCleanupButton" type="button">Remover carga antiga e recalcular</button></div><div id="billingMonthlyChart" class="billing-month-chart-scroll"></div></section>
    <dialog id="billingLegacyCleanupDialog" class="billing-payment-dialog billing-legacy-cleanup-dialog" aria-labelledby="billingLegacyCleanupTitle"><div class="billing-payment-dialog-head"><div><span class="billing-payment-dialog-kicker">Revisar carga antiga</span><h2 id="billingLegacyCleanupTitle">Remover dados importados</h2><p>Esta carga veio de uma versão antiga do Hub e pode estar elevando o faturamento e o gráfico neste navegador.</p></div><button class="billing-payment-dialog-close" type="button" data-close-legacy-cleanup aria-label="Fechar">×</button></div><div class="billing-legacy-cleanup-counts"><div><span>Vendas antigas</span><strong id="billingLegacyCleanupSales">0</strong></div><div><span>Pagamentos e reembolsos vinculados</span><strong id="billingLegacyCleanupMovements">0</strong></div><div><span>Auditorias dessas vendas</span><strong id="billingLegacyCleanupAudit">0</strong></div></div><p class="billing-payment-dialog-note">Ao confirmar, serão removidos somente os registros dessa carga e seus movimentos e auditorias associados. Vendas de outras origens, campanhas e demais dados do Hub serão preservados. Depois, o faturamento e o gráfico serão recalculados. A remoção não pode ser desfeita.</p><div class="billing-legacy-cleanup-actions"><button class="btn" type="button" data-close-legacy-cleanup>Cancelar</button><button class="btn billing-legacy-cleanup-confirm" id="billingLegacyCleanupConfirm" type="button">Remover e recalcular</button></div></dialog>
    <dialog id="billingPaymentStatusDialog" class="billing-payment-dialog" aria-labelledby="billingPaymentStatusTitle"><div class="billing-payment-dialog-head"><div><span class="billing-payment-dialog-kicker">Status do pagamento</span><h2 id="billingPaymentStatusTitle"></h2><p id="billingPaymentStatusCurrent"></p></div><button class="billing-payment-dialog-close" type="button" data-close-payment-status aria-label="Fechar">×</button></div><div id="billingPaymentStatusOptions" class="billing-payment-dialog-options"></div><p class="billing-payment-dialog-note">“Pagamento recebido” atualiza o status, mas não cria um lançamento de caixa nem informa uma data. Para isso, registre um recebimento.</p></dialog>
    <dialog id="billingManualMccMatchDialog" class="billing-payment-dialog billing-manual-mcc-match-dialog" aria-labelledby="billingManualMccMatchTitle"><div class="billing-payment-dialog-head"><div><span class="billing-payment-dialog-kicker">Revisão de vínculo MCC</span><h2 id="billingManualMccMatchTitle">Possível correspondência</h2><p>Revise conta, data, campanha e valores. Nenhuma sugestão é aplicada automaticamente.</p></div><button class="billing-payment-dialog-close" type="button" data-close-manual-mcc-match aria-label="Fechar">×</button></div><div class="billing-manual-mcc-match-body"><div id="billingManualMccMatchSale" class="billing-manual-mcc-match-sale"></div><label class="billing-manual-mcc-match-select">Conversão correspondente<select id="billingManualMccMatchCandidate"><option value="">Selecione uma sugestão…</option></select></label><div id="billingManualMccMatchDetails" class="billing-manual-mcc-match-details" aria-live="polite">Selecione uma sugestão para revisar os detalhes.</div><p id="billingManualMccMatchNote" class="billing-payment-dialog-note">A confirmação preserva a comissão individual e reduz a conversão coberta no agregado Google Ads. Valores MCC agregados não são divididos nem somados novamente; isso não confirma recebimento.</p><div class="billing-manual-mcc-match-actions"><button class="btn" type="button" data-close-manual-mcc-match>Cancelar</button><button class="btn primary" id="billingManualMccMatchConfirm" type="button" disabled>Confirmar vínculo</button></div></div></dialog>
    <div id="billingModal" class="billing-modal hidden" role="dialog" aria-modal="true" aria-labelledby="billingModalTitle"><form id="billingForm" class="billing-modal-card"><div class="panel-head"><h2 id="billingModalTitle">Nova venda</h2><button class="btn" type="button" data-close-modal>Fechar</button></div><p id="billingSourceCorrectionNotice" class="billing-notice hidden">Este lançamento está vinculado à venda provisória da base de campanhas. Data, produto, plataforma, campanha, país, hora e valor serão sincronizados com os cálculos. Data e campanha também definem a conciliação MCC e o diário associado. Recebimentos e reembolsos registrados permanecem preservados.</p><p id="billingMccCorrectionNotice" class="billing-notice hidden">Corrija o valor da conversão na moeda original e, se necessário, ajuste a plataforma. A quantidade e a confirmação continuam vinculadas à captura MCC; a plataforma manual será preservada em novas sincronizações e registrada no Histórico.</p><input type="hidden" name="sale_id"><div class="billing-form-grid">
      <label>Data da venda <input name="sale_date" type="text" inputmode="numeric" placeholder="dd/mm/aaaa" required></label>
      <label>Produto <input name="product" required></label><label id="billingPlatformField">Plataforma <input name="platform" required></label><label>Tipo de comissão <input name="commission_type" placeholder="Comissão"></label><label>Conta <input name="account"></label>
      <label id="billingSourceCampaignField" class="hidden">Campanha associada<select name="source_campaign_id"></select></label><label id="billingSourceCountryField" class="hidden">País da venda<select name="source_country_code"></select></label><label id="billingSourceTimeField" class="hidden">Hora da venda <input name="source_sale_time" type="text" inputmode="numeric" placeholder="HH:MM"></label>
      <label id="billingValueBrlField"><span id="billingValueBrlLabel">Comissão (R$)</span> <input name="value_brl" inputmode="decimal" placeholder="0,00"></label><label id="billingValueUsdField"><span id="billingValueUsdLabel">Comissão (US$)</span> <input name="value_usd" inputmode="decimal" placeholder="0,00"></label>
      <label>Status observado <select name="payment_status"><option value="unknown">Não informado</option><option value="pending">Pendente</option><option value="issued">Pagamento emitido</option><option value="partially_paid">Parcialmente paga</option><option value="paid">Pagamento recebido</option></select></label>
      <label>Data de pagamento, se conhecida <input name="payment_date" type="text" inputmode="numeric" placeholder="dd/mm/aaaa"></label>
      <label class="billing-form-wide">Observação <textarea name="notes" rows="3"></textarea></label>
      </div><div class="billing-modal-actions"><button class="btn" type="button" data-close-modal>Cancelar</button><button class="btn primary" type="submit">Salvar venda</button></div></form></div>
    <div id="billingMovementModal" class="billing-modal hidden" role="dialog" aria-modal="true" aria-labelledby="billingMovementTitle"><form id="billingMovementForm" class="billing-modal-card"><div class="panel-head"><h2 id="billingMovementTitle">Novo movimento</h2><button class="btn" type="button" data-close-movement>Fechar</button></div><input type="hidden" name="sale_id"><input type="hidden" name="type"><div class="billing-form-grid"><label>Data efetiva (opcional) <input name="effective_date" type="text" inputmode="numeric" placeholder="dd/mm/aaaa"></label><label>Valor em R$ <input name="value_brl" inputmode="decimal" placeholder="0,00"></label><label>Valor em US$ <input name="value_usd" inputmode="decimal" placeholder="0,00"></label><label class="billing-form-wide">Observação <textarea name="notes" rows="3"></textarea></label></div><div class="billing-modal-actions"><button class="btn" type="button" data-close-movement>Cancelar</button><button class="btn primary" type="submit">Registrar movimento</button></div></form></div>
  </div>`;
}

function bind(root, toast) {
  root.addEventListener('click', async event => {
    const mode = event.target.closest('[data-billing-mode]');
    if (mode) { root.dataset.mode = mode.dataset.billingMode; root.dataset.page = '1'; await refresh(root); return; }
    const period = event.target.closest('[data-billing-period]');
    if (period) { root.dataset.preset = period.dataset.billingPeriod; await refresh(root); return; }
    const monthNavigation = event.target.closest('[data-billing-month-nav]');
    if (monthNavigation) {
      const targetMonth = monthNavigation.dataset.targetMonth;
      const range = Domain.dateRangeForMonth(targetMonth);
      if (!range) return;
      root.querySelector('#billingStart').value = displayDate(range.start);
      root.querySelector('#billingEnd').value = displayDate(range.end);
      root.dataset.preset = 'custom';
      root.dataset.page = '1';
      await refresh(root);
      return;
    }
    const action = event.target.closest('[data-billing-action]');
    if (action) { await handleAction(action, root, toast); return; }
    if (event.target.closest('#billingLegacyCleanupButton')) { await openLegacyCleanupDialog(root, toast); return; }
    if (event.target.closest('#billingLegacyCleanupConfirm')) { await removeLegacyCleanup(root, toast); return; }
    if (event.target.closest('#billingOverviewConsolidate')) {
      requestManualBillingConsolidation();
      updateOverviewConsolidationButton(root);
      toast('Consolidação solicitada. A Visão Geral será atualizada se estiver aberta; ao entrar nela depois, os dados também serão relidos.');
      return;
    }
    const paymentChoice = event.target.closest('[data-payment-status-choice]');
    if (paymentChoice) { await savePaymentStatus(paymentChoice, root, toast); return; }
    if (event.target.closest('#billingManualMccMatchConfirm')) {
      if (root.dataset.mccMatchMode === 'gurumedia') await confirmGuruMediaMccMatch(root, toast);
      else await confirmManualMccMatch(root, toast);
      return;
    }
    const sort = event.target.closest('[data-billing-sort]');
    if (sort) {
      const key = sort.dataset.billingSort;
      root.dataset.direction = root.dataset.sort === key && root.dataset.direction !== 'asc' ? 'asc' : 'desc';
      root.dataset.sort = key;
      root.dataset.page = '1';
      renderTable(root);
      return;
    }
    if (event.target.closest('#billingNewSale')) { openSaleModal(root); return; }
    if (event.target.closest('#billingApplyPeriod')) { root.dataset.preset = 'custom'; root.dataset.page = '1'; await refresh(root); return; }
    if (event.target.closest('#billingPreviousPage')) { root.dataset.page = String(Math.max(1, Number(root.dataset.page || 1) - 1)); renderTable(root); return; }
    if (event.target.closest('#billingNextPage')) { root.dataset.page = String(Number(root.dataset.page || 1) + 1); renderTable(root); return; }
    if (event.target.closest('[data-close-modal]')) closeSaleModal(root);
    if (event.target.closest('[data-close-movement]')) closeMovementModal(root);
    if (event.target.closest('[data-close-payment-status]')) root.querySelector('#billingPaymentStatusDialog').close();
    if (event.target.closest('[data-close-manual-mcc-match]')) root.querySelector('#billingManualMccMatchDialog').close();
    if (event.target.closest('[data-close-legacy-cleanup]')) root.querySelector('#billingLegacyCleanupDialog').close();
  });
  root.addEventListener('change', async event => {
    if (event.target.matches('#billingManualMccMatchCandidate')) {
      if (root.dataset.mccMatchMode === 'gurumedia') updateGuruMediaMccMatchDetails(root);
      else updateManualMccMatchDetails(root);
    }
    else if (event.target.matches('#billingDimension')) await refresh(root);
    else if (event.target.matches('#billingPageSize')) { root.dataset.page = '1'; renderTable(root); }
    else if (event.target.matches('.billing-filters select')) { root.dataset.page = '1'; await refresh(root); }
  });
  root.addEventListener('input', async event => {
    if (event.target.matches('#billingSearch')) { root.dataset.page = '1'; await refresh(root); }
  });
  root.querySelector('#billingForm').addEventListener('submit', event => saveSaleForm(event, root, toast));
  root.querySelector('#billingForm').addEventListener('change', event => {
    if (!event.target.matches('[name="source_campaign_id"]')) return;
    const form = root.querySelector('#billingForm');
    const campaign = form.__manualSaleCampaigns?.find(item => item.id === event.target.value);
    if (campaign) form.elements.account.value = campaign.conta_id || campaign.conta_sufixo || '';
  });
  root.querySelector('#billingMovementForm').addEventListener('submit', event => saveMovementForm(event, root, toast));
  root.querySelector('#billingModal').addEventListener('click', event => { if (event.target.id === 'billingModal') closeSaleModal(root); });
  root.querySelector('#billingMovementModal').addEventListener('click', event => { if (event.target.id === 'billingMovementModal') closeMovementModal(root); });
  root.querySelector('#billingPaymentStatusDialog').addEventListener('click', event => { if (event.target === event.currentTarget) event.currentTarget.close(); });
  root.querySelector('#billingManualMccMatchDialog').addEventListener('click', event => { if (event.target === event.currentTarget) event.currentTarget.close(); });
  root.querySelector('#billingLegacyCleanupDialog').addEventListener('click', event => { if (event.target === event.currentTarget) event.currentTarget.close(); });
  root.__billingSyncUnsubscribe = subscribeBillingSync(message => {
    if (message.type === 'manual-pending-changed') updateOverviewConsolidationButton(root);
    if (message.type === 'automatic-billing-updated' && root.isConnected) void refresh(root);
  });
}

function updateOverviewConsolidationButton(root) {
  const button = root.querySelector('#billingOverviewConsolidate');
  if (button) button.classList.toggle('hidden', !isManualBillingConsolidationPending());
}

function markOverviewConsolidationPending(root) {
  markManualBillingConsolidationPending();
  updateOverviewConsolidationButton(root);
}

async function syncLegacyCleanupButton(root, toast = () => {}) {
  const button = root.querySelector('#billingLegacyCleanupButton');
  try {
    const preview = await Storage.previewLegacyBillingSeedCleanup();
    button.classList.toggle('hidden', !preview.installed || preview.sales + preview.movements + preview.audit === 0);
  } catch (error) {
    button.classList.add('hidden');
    toast(`Não foi possível verificar a carga antiga: ${error.message}`, true);
  }
}

function formatCount(value) {
  return new Intl.NumberFormat('pt-BR').format(value);
}

async function openLegacyCleanupDialog(root, toast) {
  const button = root.querySelector('#billingLegacyCleanupButton');
  button.disabled = true;
  try {
    const preview = await Storage.previewLegacyBillingSeedCleanup();
    if (!preview.installed || preview.sales + preview.movements + preview.audit === 0) {
      button.classList.add('hidden');
      toast('Nenhum dado da carga antiga foi encontrado.');
      return;
    }
    root.querySelector('#billingLegacyCleanupSales').textContent = formatCount(preview.sales);
    root.querySelector('#billingLegacyCleanupMovements').textContent = formatCount(preview.movements);
    root.querySelector('#billingLegacyCleanupAudit').textContent = formatCount(preview.audit);
    root.querySelector('#billingLegacyCleanupDialog').showModal();
  } catch (error) {
    toast(`Não foi possível revisar a carga antiga: ${error.message}`, true);
  } finally {
    button.disabled = false;
  }
}

async function removeLegacyCleanup(root, toast) {
  const button = root.querySelector('#billingLegacyCleanupConfirm');
  button.disabled = true;
  try {
    const removed = await Storage.removeLegacyBillingSeed();
    if (removed.sales > 0) markOverviewConsolidationPending(root);
    root.querySelector('#billingLegacyCleanupDialog').close();
    await syncLegacyCleanupButton(root, toast);
    await refresh(root);
    if (!removed.installed || removed.sales + removed.movements + removed.audit === 0) {
      toast('A carga antiga já não tinha registros para remover.');
      return;
    }
    toast(`Carga antiga removida: ${formatCount(removed.sales)} venda(s), ${formatCount(removed.movements)} movimento(s) e ${formatCount(removed.audit)} auditoria(s). Faturamento e gráfico atualizados.`);
  } catch (error) {
    toast(`Não foi possível remover a carga antiga: ${error.message}`, true);
  } finally {
    button.disabled = false;
  }
}

async function refresh(root) {
  const preset = root.dataset.preset || 'current';
  const range = preset === 'custom'
    ? { start: Domain.parseBrazilianDate(root.querySelector('#billingStart').value), end: Domain.parseBrazilianDate(root.querySelector('#billingEnd').value) }
    : Domain.dateRangeFor(preset);
  if (!range.start || !range.end || range.start > range.end) {
    root.querySelector('#billingCaption').textContent = 'Informe um período válido em dia/mês/ano.';
    root.querySelector('#billingKpis').innerHTML = '';
    root.querySelector('#billingSalesBody').innerHTML = '<tr><td class="billing-empty" colspan="12">Corrija o período para ver os registros.</td></tr>';
    return;
  }
  root.querySelector('#billingStart').value = displayDate(range.start);
  root.querySelector('#billingEnd').value = displayDate(range.end);
  root.dataset.start = range.start;
  root.dataset.end = range.end;
  root.dataset.page ||= '1';
  root.dataset.mode ||= 'competence';
  const mode = root.dataset.mode;
  root.querySelectorAll('[data-billing-mode]').forEach(button => button.classList.toggle('active', button.dataset.billingMode === mode));
  root.querySelectorAll('[data-billing-period]').forEach(button => button.classList.toggle('active', button.dataset.billingPeriod === preset));
  await updateMonthNavigation(root, range, mode);
  const [raw, rawAllSales] = await Promise.all([
    mode === 'competence'
      ? Storage.querySalesByDate(range.start, range.end)
      : Storage.queryMovementsByDate(range.start, range.end),
    Storage.queryAllSales(),
  ]);
  const campaigns = root.__getBillingCampaigns?.() || [];
  const allSales = Domain.resolveMccSalePlatforms(rawAllSales, campaigns, root.__inferBillingCampaignPlatform);
  const manualMccMatchCandidates = root.__getManualMccMatchCandidates?.() || [];
  const guruMediaMccMatchCandidates = root.__getGuruMediaMccMatchCandidates?.(allSales) || [];
  const salesMap = new Map();
  let rows;
  let movements;
  let sales;
  if (mode === 'competence') {
    sales = Domain.resolveMccSalePlatforms(raw, campaigns, root.__inferBillingCampaignPlatform);
    movements = await Storage.movementsForSales(sales.map(sale => sale.sale_id));
    for (const sale of sales) salesMap.set(sale.sale_id, sale);
    rows = sales.map(sale => ({ sale, movements: movements.filter(move => move.sale_id === sale.sale_id) }));
  } else {
    movements = raw;
    sales = Domain.resolveMccSalePlatforms(await Storage.salesByIds(movements.map(move => move.sale_id)), campaigns, root.__inferBillingCampaignPlatform);
    for (const sale of sales) salesMap.set(sale.sale_id, sale);
    rows = movements.map(movement => ({ ...movement, sale: salesMap.get(movement.sale_id) || null }));
  }
  const filters = getFilters(root);
  const visibleRows = Domain.filterRows(rows, filters).filter(row => filters.recordState === 'all' || (filters.recordState === 'cancelled' ? row.sale?.active === false : row.sale?.active !== false));
  const visibleSaleIds = new Set(visibleRows.map(row => row.sale?.sale_id).filter(Boolean));
  const visibleSales = sales.filter(sale => visibleSaleIds.has(sale.sale_id) && (filters.recordState === 'all' || (filters.recordState === 'cancelled' ? sale.active === false : sale.active !== false)));
  const visibleMovements = mode === 'competence' ? movements.filter(move => visibleSaleIds.has(move.sale_id)) : visibleRows;
  root.__billing = { mode, range, rows: visibleRows, sales: visibleSales, movements: visibleMovements, salesMap, allMovements: movements, allSales, manualMccMatchCandidates, guruMediaMccMatchCandidates };
  let reviewAlert=root.querySelector('#billingGuruMatchAlert');
  if(!reviewAlert){reviewAlert=document.createElement('section');reviewAlert.id='billingGuruMatchAlert';reviewAlert.className='billing-guru-match-alert';root.querySelector('#billingKpis').after(reviewAlert)}
  const reviewIds=[...new Set(guruMediaMccMatchCandidates.map(item=>item.sale_id))];
  reviewAlert.hidden=!reviewIds.length;
  reviewAlert.innerHTML=reviewIds.length?'<strong>Possíveis vendas duplicadas · revisar Google Ads</strong><p>Estas vendas podem estar somadas também como conversões do Google Ads. Confira antes de vincular.</p>'+reviewIds.map(id=>{const sale=allSales.find(row=>row.sale_id===id);return sale?`<button type="button" class="billing-guru-match-button" data-billing-action="gurumedia-mcc-match" data-sale-id="${esc(id)}">Revisar MCC · ${esc(sale.product)}</button>`:''}).join(''):'';
  populateFilters(root, sales);
  renderKpis(root);
  renderAggregate(root);
  renderTable(root);
  await renderMonthlyChart(root);
}

async function updateMonthNavigation(root, range, mode) {
  const month = range.start.slice(0, 7);
  root.querySelector('#billingMonthLabel').textContent = new Intl.DateTimeFormat('pt-BR', {
    month: 'long', year: 'numeric', timeZone: 'UTC',
  }).format(new Date(`${month}-01T00:00:00Z`));
  const key = `${mode}:${month}`;
  if (root.dataset.billingMonthNavKey === key) return;
  root.dataset.billingMonthNavKey = key;
  const previousButton = root.querySelector('[data-billing-month-nav="previous"]');
  const nextButton = root.querySelector('[data-billing-month-nav="next"]');
  previousButton.disabled = true;
  nextButton.disabled = true;
  previousButton.dataset.targetMonth = '';
  nextButton.dataset.targetMonth = '';
  try {
    const [previousMonth, nextMonth] = await Promise.all([
      Storage.adjacentRecordedMonth(mode, month, 'previous'),
      Storage.adjacentRecordedMonth(mode, month, 'next'),
    ]);
    if (root.dataset.billingMonthNavKey !== key) return;
    previousButton.dataset.targetMonth = previousMonth || '';
    nextButton.dataset.targetMonth = nextMonth || '';
    previousButton.disabled = !previousMonth;
    nextButton.disabled = !nextMonth;
  } catch {
    previousButton.disabled = true;
    nextButton.disabled = true;
  }
}

function getFilters(root) {
  return {
    platform: root.querySelector('#billingPlatform').value || 'all',
    product: root.querySelector('#billingProduct').value || 'all',
    account: root.querySelector('#billingAccount').value || 'all',
    status: root.querySelector('#billingStatus').value || 'all',
    recordState: root.querySelector('#billingRecordState').value || 'active',
    search: root.querySelector('#billingSearch').value || '',
  };
}

function invalidateMonthNavigation(root) {
  delete root.dataset.billingMonthNavKey;
}

function populateFilters(root, sales) {
  for (const [selector, key, allLabel] of [['#billingPlatform', 'platform', 'Todas'], ['#billingProduct', 'product', 'Todos'], ['#billingAccount', 'account', 'Todas']]) {
    const select = root.querySelector(selector), selected = select.value || 'all';
    const values = [...new Set(sales.map(sale => sale[key]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
    select.innerHTML = `<option value="all">${allLabel}</option>${values.map(value => `<option value="${esc(value)}">${esc(value)}</option>`).join('')}`;
    select.value = values.includes(selected) ? selected : 'all';
  }
}

function renderKpis(root) {
  const context = root.__billing;
  const html = context.mode === 'competence' ? competenceKpis(context.sales, context.movements, context.allSales) : cashKpis(context.movements);
  root.querySelector('#billingKpis').innerHTML = `${lifetimeTotalKpi(context.allSales)}${html}`;
  root.querySelector('#billingDetailTitle').textContent = context.mode === 'competence' ? 'Vendas por competência' : 'Movimentos por caixa';
  root.querySelector('#billingAggregateTitle').textContent = context.mode === 'competence' ? 'Faturamento por dimensão' : 'Movimentos de caixa por dimensão';
  root.querySelector('#billingCaption').textContent = `${displayDate(context.range.start)} a ${displayDate(context.range.end)} · ${context.mode === 'competence' ? 'Data da venda' : 'Data efetiva do movimento'}.`;
}

function lifetimeTotalKpi(sales) {
  const activeSales = sales.filter(sale => sale.active !== false);
  const grossBrl = Domain.sumCurrency(activeSales, 'value_brl');
  const grossUsd = Domain.sumCurrency(activeSales, 'value_usd');
  const note = `Bruto do histórico por competência · inclui provisórias · exclui vendas canceladas`;
  return kpi('Faturamento total', paired(grossBrl, grossUsd), note);
}

function competenceKpis(sales, movements, allSales) {
  const summary = Domain.summarizeCompetence(sales, movements);
  const lifetimeSalesCount = new Intl.NumberFormat('pt-BR', { maximumFractionDigits:2 }).format(Domain.totalSalesCount(allSales));
  return [
    kpi('Faturamento bruto', paired(summary.grossBrl, summary.grossUsd)),
    kpi('Reembolsos', paired(summary.refundBrl, summary.refundUsd)),
    kpi('Faturamento líquido', paired(summary.netBrl, summary.netUsd)),
    kpi('Total de vendas', lifetimeSalesCount, 'Histórico completo · inclui conversões MCC · exclui canceladas'),
    kpi('Pendente', paired(summary.pendingBrl, summary.pendingUsd), `${summary.pendingCount} venda(s) pendentes, com pagamento emitido ou parciais`),
    kpi('Vendas', String(summary.salesCount), `${summary.paidWithoutDateCount} pagas sem data de recebimento`),
    kpi('Média por conversão', `${money(summary.averageBrl, 'BRL')}${summary.missingBrlCount ? ' *' : ''} · ${money(summary.averageUsd, 'USD')}${summary.missingUsdCount ? ' *' : ''}`),
  ].join('');
}

function cashKpis(movements) {
  const summary = Domain.summarizeCash(movements);
  return [
    kpi('Recebimentos', paired(summary.receiptsBrl, summary.receiptsUsd)),
    kpi('Reembolsos', paired(summary.refundsBrl, summary.refundsUsd)),
    kpi('Caixa líquido', paired(summary.netBrl, summary.netUsd)),
    kpi('Movimentos', String(summary.movementCount), `${summary.receiptCount} recebimento(s) · ${summary.refundCount} reembolso(s)`),
  ].join('') + `<div class="billing-cash-note">Pagamentos sem data efetiva não entram neste período de caixa.</div>`;
}

function kpi(label, value, note = '') {
  return `<article class="card billing-kpi"><span>${esc(label)}</span><strong>${value}</strong>${note ? `<small>${esc(note)}</small>` : ''}</article>`;
}

function paired(brl, usd) {
  return `<span class="billing-pair"><span>${money(brl.amount, 'BRL', brl.complete)}</span><span>${money(usd.amount, 'USD', usd.complete)}</span></span>`;
}

function renderAggregate(root) {
  const context = root.__billing;
  const dimension = root.querySelector('#billingDimension').value;
  const aggregates = context.mode === 'competence'
    ? Domain.aggregateBy(context.sales, context.movements, dimension)
    : Domain.aggregateCashBy(context.movements, context.salesMap, dimension);
  const isCompetence = context.mode === 'competence';
  root.querySelector('#billingAggregateHead').innerHTML = `<tr><th>${Domain.BILLING_DIMENSIONS[dimension]}</th>${isCompetence ? '<th class="num">Vendas</th><th class="num">Bruto R$</th><th class="num">Bruto US$</th><th class="num">Líquido R$</th><th class="num">Líquido US$</th>' : '<th class="num">Movimentos</th><th class="num">Recebimentos R$</th><th class="num">Recebimentos US$</th><th class="num">Reembolsos R$</th><th class="num">Reembolsos US$</th><th class="num">Caixa líquido R$</th><th class="num">Caixa líquido US$</th>'}</tr>`;
  root.querySelector('#billingAggregateBody').innerHTML = aggregates.length ? aggregates.map(item => isCompetence
    ? `<tr><td>${esc(item.key)}</td><td class="num">${item.sales}</td><td class="num">${money(item.grossBrl.amount, 'BRL', item.grossBrl.complete)}</td><td class="num">${money(item.grossUsd.amount, 'USD', item.grossUsd.complete)}</td><td class="num">${money(item.netBrl.amount, 'BRL', item.netBrl.complete)}</td><td class="num">${money(item.netUsd.amount, 'USD', item.netUsd.complete)}</td></tr>`
    : `<tr><td>${esc(item.key)}</td><td class="num">${item.movements}</td><td class="num">${money(item.receiptsBrl.amount, 'BRL', item.receiptsBrl.complete)}</td><td class="num">${money(item.receiptsUsd.amount, 'USD', item.receiptsUsd.complete)}</td><td class="num">${money(item.refundsBrl.amount, 'BRL', item.refundsBrl.complete)}</td><td class="num">${money(item.refundsUsd.amount, 'USD', item.refundsUsd.complete)}</td><td class="num">${money(item.netBrl.amount, 'BRL', item.netBrl.complete)}</td><td class="num">${money(item.netUsd.amount, 'USD', item.netUsd.complete)}</td></tr>`
  ).join('') : `<tr><td colspan="8" class="billing-empty">Sem dados nesse período e dimensão.</td></tr>`;
}

async function renderMonthlyChart(root) {
  const context = root.__billing;
  const cash = context.mode === 'cash';
  const title = cash ? 'Caixa líquido mensal (R$)' : 'Faturamento mensal (R$)';
  const requestId = ++chartRenderSequence;
  root.querySelector('#billingMonthlyChartTitle').textContent = title;
  const endMonth = context.range.end.slice(0, 7);
  const chartStart = new Date(`${endMonth}-01T00:00:00Z`);
  chartStart.setUTCMonth(chartStart.getUTCMonth() - 11);
  const chartRange = { start: chartStart.toISOString().slice(0, 10), end: context.range.end };
  const rateNote = chartRateNote(root);
  root.querySelector('#billingMonthlyChartCaption').textContent = cash
    ? `Caixa líquido dos últimos 12 meses até ${displayDate(chartRange.end)} · ${rateNote} · todos os movimentos, sem os filtros da tabela.`
    : `Faturamento bruto por competência nos últimos 12 meses até ${displayDate(chartRange.end)} · ${rateNote} · todas as vendas ativas, sem os filtros da tabela.`;
  let series;
  try {
    if (cash) {
      const rawMovements = await Storage.queryMovementsByDate(chartRange.start, chartRange.end);
      series = Domain.monthlyFinancialSeries({ movements:rawMovements, ...chartRange, mode:'cash', exchangeRate:root.__billingExchangeRate });
    } else {
      const rawSales = await Storage.querySalesByDate(chartRange.start, chartRange.end);
      series = Domain.monthlyFinancialSeries({ sales:rawSales, ...chartRange, mode:'competence', exchangeRate:root.__billingExchangeRate });
    }
  } catch {
    if (requestId !== chartRenderSequence) return;
    root.querySelector('#billingMonthlyChart').innerHTML = '<p class="billing-chart-empty">Não foi possível carregar a série mensal agora.</p>';
    return;
  }
  if (requestId !== chartRenderSequence) return;
  if (!series.some(item => item.records > 0)) {
    root.querySelector('#billingMonthlyChart').innerHTML = '<p class="billing-chart-empty">Nenhum lançamento deste navegador no período selecionado.</p>';
    return;
  }
  while (series.length > 1 && series[0].records === 0) series.shift();
  const chartHost = root.querySelector('#billingMonthlyChart');
  chartHost.innerHTML = buildMonthlyChartSvg(series, title, chartHost.clientWidth);
}

function chartRateNote(root) {
  const rate = root.__billingExchangeRate;
  if (typeof rate !== 'number' || !Number.isFinite(rate) || rate <= 0) return 'USD sem conversão: taxa operacional indisponível';
  const formattedRate = new Intl.NumberFormat('pt-BR', { minimumFractionDigits:4, maximumFractionDigits:4 }).format(rate);
  const quote = root.__billingExchangeRateQuote || {};
  const source = quote.isFallback ? 'taxa legada' : quote.quoteDate ? `PTAX venda de ${displayDate(quote.quoteDate)}` : 'taxa operacional';
  const stale = quote.isStale && !quote.isFallback ? ' · cotação desatualizada' : '';
  return `USD convertido a R$ ${formattedRate}/US$ 1 · ${source}${stale}`;
}

function chartUsdEquivalentRateNote(root) {
  const rate = root.__billingExchangeRate;
  if (typeof rate !== 'number' || !Number.isFinite(rate) || rate <= 0) return 'BRL sem conversão: taxa operacional indisponível';
  const formattedRate = new Intl.NumberFormat('pt-BR', { minimumFractionDigits:4, maximumFractionDigits:4 }).format(rate);
  const quote = root.__billingExchangeRateQuote || {};
  const source = quote.isFallback ? 'taxa legada' : quote.quoteDate ? `PTAX venda de ${displayDate(quote.quoteDate)}` : 'taxa operacional';
  const stale = quote.isStale && !quote.isFallback ? ' · cotação desatualizada' : '';
  return `BRL convertido a US$ pela taxa R$ ${formattedRate}/US$ 1 · ${source}${stale}`;
}

function buildMonthlyChartSvg(series, title, availableWidth = 720) {
  if (!series.length) return '<p class="billing-chart-empty">Não há dados para o período selecionado.</p>';
  const width = Math.max(360, availableWidth || 720, series.length * 82);
  const height = 310;
  const left = 88, right = 18, top = 44, bottom = 48;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const values = series.map(item => item.value).filter(value => typeof value === 'number' && Number.isFinite(value));
  let min = Math.min(0, ...values), max = Math.max(0, ...values);
  if (min === max) max = min === 0 ? 1 : min + Math.abs(min) * .1;
  const y = value => top + (max - value) / (max - min) * plotHeight;
  const zeroY = y(0);
  const slot = plotWidth / series.length;
  const barWidth = Math.min(56, Math.max(8, slot * .62));
  const axis = new Intl.NumberFormat('pt-BR', { style:'currency', currency:'BRL', maximumFractionDigits:0 });
  const amount = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
  const month = key => new Intl.DateTimeFormat('pt-BR', { month: 'short', year: '2-digit', timeZone: 'UTC' }).format(new Date(`${key}-01T00:00:00Z`)).replace('.', '');
  const ticks = Array.from({ length: 5 }, (_, index) => min + (max - min) * index / 4);
  const grid = ticks.map(value => {
    const tickY = y(value);
    return `<g class="billing-chart-grid"><line x1="${left}" y1="${tickY.toFixed(2)}" x2="${width - right}" y2="${tickY.toFixed(2)}"></line><text x="${left - 9}" y="${(tickY + 4).toFixed(2)}" text-anchor="end">${esc(axis.format(value))}</text></g>`;
  }).join('');
  const bars = series.map((item, index) => {
    const center = left + slot * (index + .5);
    const label = month(item.key);
    const valueLabel = item.value == null ? '—' : `${amount.format(item.value)}${item.complete ? '' : '*'}`;
    const totalTooltip = item.value == null
      ? `${label}: equivalente em R$ indisponível${item.records ? ` (${item.records} registros); verifique valores de origem e a taxa USD/BRL` : ''}`
      : `${label}: R$ ${amount.format(item.value)}${item.complete ? '' : ` (parcial; ${item.missingAmounts} registro(s) sem valor conversível)`}`;
    const manualTooltip = item.manualBrl?.records
      ? item.manualBrl.amount == null
        ? `${item.manualBrl.records} lançamento(s) manual(is) incluído(s); valor manual ausente em ${item.manualBrl.missing} registro(s)`
        : `${item.manualBrl.records} lançamento(s) manual(is) incluído(s): R$ ${amount.format(item.manualBrl.amount)}${item.manualBrl.missing ? ` (valor ausente em ${item.manualBrl.missing} registro(s))` : ''}`
      : '';
    const tooltip = [totalTooltip, manualTooltip].filter(Boolean).join(' · ');
    let rect = '';
    if (item.value != null) {
      const valueY = y(item.value);
      const barY = Math.min(valueY, zeroY);
      const barHeight = Math.max(2, Math.abs(zeroY - valueY));
      rect = `<rect class="billing-chart-bar" x="${(center - barWidth / 2).toFixed(2)}" y="${barY.toFixed(2)}" width="${barWidth.toFixed(2)}" height="${barHeight.toFixed(2)}" rx="2"><title>${esc(tooltip)}</title></rect>`;
    }
    const labelY = item.value == null ? zeroY - 8 : item.value < 0 ? y(item.value) + 15 : y(item.value) - 8;
    return `<g class="billing-chart-column">${rect}<text class="billing-chart-value" x="${center.toFixed(2)}" y="${Math.max(14, Math.min(height - 30, labelY)).toFixed(2)}" text-anchor="middle"><title>${esc(tooltip)}</title>${esc(valueLabel)}</text><text class="billing-chart-month" x="${center.toFixed(2)}" y="${height - 23}" text-anchor="middle">${esc(label)}</text></g>`;
  }).join('');
  return `<svg class="billing-month-chart-svg" role="img" aria-label="${esc(title)}" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg"><title>${esc(title)}</title>${grid}<line class="billing-chart-zero" x1="${left}" y1="${zeroY.toFixed(2)}" x2="${width - right}" y2="${zeroY.toFixed(2)}"></line>${bars}</svg>`;
}

function renderTable(root) {
  const context = root.__billing;
  if (!context) return;
  const mode = context.mode;
  let rows = [...context.rows];
  const sortKey = root.dataset.sort || (mode === 'competence' ? 'sale_date' : 'effective_date');
  const direction = root.dataset.direction || 'desc';
  rows.sort((a, b) => Domain.compareRows(a, b, sortKey === 'effective_date' ? 'date' : sortKey, direction));
  const size = Number(root.querySelector('#billingPageSize').value || 50);
  const page = Domain.paginate(rows, Number(root.dataset.page || 1), size);
  root.dataset.page = String(page.page);
  root.querySelector('#billingCount').textContent = `${page.total} ${page.total === 1 ? 'registro' : 'registros'}`;
  root.querySelector('#billingPageSummary').textContent = page.total ? `Página ${page.page} de ${page.pages} · ${page.total} registros` : 'Nenhum registro';
  root.querySelector('#billingPreviousPage').disabled = page.page <= 1;
  root.querySelector('#billingNextPage').disabled = page.page >= page.pages;
  const columns = mode === 'competence'
    ? [['sale_date','Data da venda'],['product','Produto'],['platform','Plataforma'],['commission_type','Tipo'],['conversion_count','Conversões'],['account','Conta'],['confirmation_status','Confirmação'],['value_usd','Valor US$'],['value_brl','Valor R$'],['payment_status','Status'],['payment_date','Data do pagamento'],['refund','Reembolso'],['notes','Observação'],['actions','Ação']]
    : [['effective_date','Data efetiva'],['product','Produto'],['platform','Plataforma'],['type','Movimento'],['account','Conta'],['value_usd','Valor US$'],['value_brl','Valor R$'],['payment_status','Status da venda'],['source','Origem'],['notes','Observação'],['actions','Ação']];
  root.querySelector('#billingSalesHead').innerHTML = `<tr>${columns.map(([key, label]) => `<th>${key === 'actions' ? esc(label) : `<button class="billing-sort ${sortKey === key ? 'active' : ''}" data-billing-sort="${key}" type="button">${esc(label)}${sortKey === key ? (direction === 'asc' ? ' ↑' : ' ↓') : ''}</button>`}</th>`).join('')}</tr>`;
  root.querySelector('#billingSalesBody').innerHTML = page.rows.length ? page.rows.map((row, index) => mode === 'competence' ? saleRow(row.sale || row, row.movements || [], index, root) : movementRow(row, index)).join('') : `<tr><td colspan="${columns.length}" class="billing-empty">Nenhum registro encontrado para os filtros selecionados.</td></tr>`;
}

function saleRow(sale, movements, index, root) {
  const receipts = movements.filter(move => move.type === 'receipt');
  const refunds = movements.filter(move => move.type === 'refund');
  const paymentDates = [...new Set(receipts.map(move => move.effective_date).filter(Boolean))].sort();
  const refundBrl = Domain.sumCurrency(refunds, 'value_brl'), refundUsd = Domain.sumCurrency(refunds, 'value_usd');
  const isMccAggregate = sale.source === 'mcc_conversion_aggregate';
  const sourceLinked = sale.source === 'hub_manual_capture' && sale.source_ref;
  const matchCount = sourceLinked ? (root.__billing?.manualMccMatchCandidates || []).filter(item => item.manual_billing_sale_id === sale.sale_id).length : 0;
  const guruMatchCount = sale.source === 'gurumedia_postback' ? (root.__billing?.guruMediaMccMatchCandidates || []).filter(item => item.sale_id === sale.sale_id).length : 0;
  const matchAction = matchCount ? `<button class="btn billing-manual-mcc-match-action" data-billing-action="manual-mcc-match" data-sale-id="${esc(sale.sale_id)}">Vincular MCC (${matchCount})</button>` : '';
  const guruMediaMatchAction = sale.source === 'gurumedia_postback'
    ? sale.mcc_match_aggregate_id
      ? `<button class="btn billing-manual-mcc-match-action" data-billing-action="gurumedia-mcc-unlink" data-sale-id="${esc(sale.sale_id)}">Remover vínculo MCC</button>`
      : guruMatchCount ? `<button class="btn billing-manual-mcc-match-action" data-billing-action="gurumedia-mcc-match" data-sale-id="${esc(sale.sale_id)}">Revisar MCC (${guruMatchCount})</button>` : ''
    : '';
  const actions = `<div class="billing-action-buttons"><button class="btn" data-billing-action="edit" data-sale-id="${esc(sale.sale_id)}">Editar</button>${matchAction}${guruMediaMatchAction}${sale.active === false ? '' : `<button class="btn" data-billing-action="receipt" data-sale-id="${esc(sale.sale_id)}">Recebimento</button><button class="btn" data-billing-action="refund" data-sale-id="${esc(sale.sale_id)}">Reembolso</button>`}<button class="btn" data-billing-action="audit" data-sale-id="${esc(sale.sale_id)}">Histórico</button>${isMccAggregate || sale.active === false ? '' : `<button class="btn billing-danger" data-billing-action="cancel" data-sale-id="${esc(sale.sale_id)}">Cancelar</button>`}</div>`;
  const confirmation = sale.mcc_match_aggregate_id
    ? `<span class="billing-confirmation billing-confirmation-covered" title="Vinculada ao agregado ${esc(sale.mcc_match_aggregate_id)}; o vínculo não confirma pagamento.">Vinculada · Google Ads</span>`
    : sale.confirmation_status === 'confirmed'
    ? `<span class="billing-confirmation billing-confirmation-confirmed" title="Confirmada pela importação ${esc(sale.confirmation_source || 'MCC D−1')}">Confirmada · ${esc(sale.confirmation_source || 'MCC D−1')}</span>`
    : sale.confirmation_status === 'manual'
      ? '<span class="billing-confirmation billing-confirmation-manual">Lançamento manual</span>'
      : sale.confirmation_status === 'provisional'
        ? `<span class="billing-confirmation billing-confirmation-provisional">Provisória · ${esc(sale.confirmation_source || 'MCC D0')}</span>`
        : sale.confirmation_status === 'not_confirmed'
          ? `<span class="billing-confirmation billing-confirmation-unconfirmed">Não confirmada · ${esc(sale.confirmation_source || 'MCC D−1')}</span>`
          : sale.confirmation_status === 'represented_by_manual'
            ? '<span class="billing-confirmation billing-confirmation-covered">Coberta por lançamento manual</span>'
            : sale.confirmation_status === 'represented_by_billing_sale'
              ? '<span class="billing-confirmation billing-confirmation-covered">Coberta por venda individual</span>'
      : '—';
  const count = new Intl.NumberFormat('pt-BR', { maximumFractionDigits:2 }).format(Number(sale.conversion_count ?? 1));
  const paymentStatus = Domain.BILLING_STATUSES[sale.payment_status] || Domain.BILLING_STATUSES.unknown;
  const productLabel = Domain.displayProductName(sale.product);
  const usdEquivalent = Domain.billingValueInUsdForPresentation(sale, root.__billingExchangeRate);
  const usdValue = money(usdEquivalent.amount, 'USD');
  const usdCell = usdEquivalent.source === 'brl' && usdEquivalent.amount != null
    ? `<span title="${esc(`Equivalente calculado de ${money(sale.value_brl, 'BRL')}; não gravado no lançamento. ${sale.value_brl === 0 ? 'R$ 0,00 equivale a US$ 0,00 sem necessidade de cotação.' : chartUsdEquivalentRateNote(root)}`)}">${usdValue}*</span>`
    : usdValue;
  const brlEquivalent = Domain.billingValueInBrlForPresentation(sale, root.__billingExchangeRate);
  const brlValue = money(brlEquivalent.amount, 'BRL');
  const brlCell = brlEquivalent.source === 'usd' && brlEquivalent.amount != null
    ? `<span title="${esc(`Equivalente calculado de ${money(sale.value_usd, 'USD')}; não gravado no lançamento. ${sale.value_usd === 0 ? 'US$ 0,00 equivale a R$ 0,00 sem necessidade de cotação.' : chartRateNote(root)}`)}">${brlValue}*</span>`
    : brlValue;
  const paymentStatusButton = `<button class="billing-status billing-status-button billing-status-${esc(sale.payment_status)}" data-billing-action="payment-status" data-sale-id="${esc(sale.sale_id)}" type="button" title="Alterar status do pagamento" aria-label="Alterar status do pagamento de ${esc(sale.product)}. Atual: ${esc(paymentStatus)}">${esc(paymentStatus)}</button>`;
  const rowStateClass = sale.active === false ? sale.confirmation_status === 'represented_by_billing_sale' ? 'billing-covered' : 'billing-cancelled' : '';
  return `<tr class="${rowStateClass}" data-billing-row="${esc(sale.sale_id)}"><td>${displayDate(sale.sale_date)}</td><td class="billing-product-cell" title="${esc(productLabel)}"><span>${esc(productLabel)}</span></td><td>${esc(sale.platform)}</td><td>${esc(sale.commission_type)}</td><td class="num">${count}</td><td>${esc(sale.account)}</td><td>${confirmation}</td><td class="num">${usdCell}</td><td class="num">${brlCell}</td><td>${paymentStatusButton}</td><td>${paymentDates.map(displayDate).join(', ') || '—'}</td><td>${refunds.length ? `${money(refundBrl.amount, 'BRL', refundBrl.complete)} · ${money(refundUsd.amount, 'USD', refundUsd.complete)}` : '—'}</td><td title="${esc(sale.notes)}">${esc(sale.notes || '—')}</td><td class="billing-actions-cell">${actions}<div class="billing-audit hidden" id="billingAudit-${esc(sale.sale_id)}"></div></td></tr>`;
}

function movementRow(movement) {
  const sale = movement.sale || {};
  const product=sale.product||'Venda indisponível';
  const productLabel = Domain.displayProductName(product);
  return `<tr data-billing-row="${esc(movement.movement_id)}"><td>${displayDate(movement.effective_date)}</td><td class="billing-product-cell" title="${esc(productLabel)}"><span>${esc(productLabel)}</span></td><td>${esc(sale.platform)}</td><td><span class="billing-status billing-status-${movement.type === 'refund' ? 'pending' : 'paid'}">${movement.type === 'refund' ? 'Reembolso' : 'Recebimento'}</span></td><td>${esc(sale.account)}</td><td class="num">${money(movement.value_usd, 'USD')}</td><td class="num">${money(movement.value_brl, 'BRL')}</td><td>${esc(Domain.BILLING_STATUSES[sale.payment_status] || Domain.BILLING_STATUSES.unknown)}</td><td>${esc(movement.source)}</td><td>${esc(movement.notes || sale.notes || '—')}</td><td class="billing-actions-cell"><button class="btn" data-billing-action="audit" data-sale-id="${esc(sale.sale_id)}">Histórico</button><div class="billing-audit hidden" id="billingAudit-${esc(sale.sale_id)}"></div></td></tr>`;
}

async function handleAction(button, root, toast) {
  const { billingAction: action, saleId } = button.dataset;
  try {
    const storedSale = (await Storage.salesByIds([saleId]))[0];
    const sale = Domain.resolveMccSalePlatforms([storedSale], root.__getBillingCampaigns?.() || [], root.__inferBillingCampaignPlatform)[0];
    if (!sale) throw new Error('A venda não foi encontrada.');
    if (action === 'manual-mcc-match') { openManualMccMatchDialog(root, sale, toast); return; }
    if (action === 'gurumedia-mcc-match') { openGuruMediaMccMatchDialog(root, sale, toast); return; }
    if (action === 'gurumedia-mcc-unlink') {
      if (!confirm(`Remover o vínculo Google Ads desta venda GuruMedia? A venda e o agregado MCC serão mantidos; a conversão e o valor reportados serão restaurados no Faturamento.`)) return;
      if (typeof root.__unlinkGuruMediaSaleFromMcc !== 'function') throw new Error('A ação de remover o vínculo não está disponível.');
      await root.__unlinkGuruMediaSaleFromMcc({ saleId });
      markOverviewConsolidationPending(root);
      invalidateMonthNavigation(root);
      await refresh(root);
      toast('Vínculo removido; o agregado Google Ads voltou aos totais.');
      return;
    }
    if (action === 'payment-status') { openPaymentStatusDialog(root, sale); return; }
    if (action === 'edit') { openSaleModal(root, sale); return; }
    if (action === 'receipt' || action === 'refund') { openMovementModal(root, sale, action === 'refund' ? 'refund' : 'receipt'); return; }
    if (action === 'audit') { await toggleAudit(root, saleId, button); return; }
    if (action === 'cancel') {
      if (!confirm(`Cancelar o registro de ${sale.product}? A venda e seus movimentos serão preservados.`)) return;
      const reason = prompt('Informe o motivo do cancelamento:');
      if (reason == null) return;
      if (root.__cancelSale) await root.__cancelSale({ saleId, reason });
      else await Storage.cancelSale(saleId, reason);
      markOverviewConsolidationPending(root);
      invalidateMonthNavigation(root);
      toast('Venda cancelada sem apagar o histórico.');
      await refresh(root);
    }
  } catch (error) { toast(error.message, true); }
}

function openManualMccMatchDialog(root, sale, toast) {
  const candidates = (root.__billing?.manualMccMatchCandidates || []).filter(item => item.manual_billing_sale_id === sale.sale_id);
  if (!candidates.length) { toast('Nenhuma sugestão compatível está disponível. Atualize o Faturamento e tente novamente.', true); return; }
  root.dataset.mccMatchMode = 'manual';
  root.__manualMccMatchCandidates = candidates;
  root.dataset.manualMccMatchSaleId = String(sale.source_ref || '');
  root.querySelector('#billingManualMccMatchSale').textContent = `${sale.product || 'Produto não identificado'} · ${displayDate(sale.sale_date)} · conta ${sale.account || 'não identificada'} · valor manual ${money(sale.value_brl, 'BRL')}`;
  const select = root.querySelector('#billingManualMccMatchCandidate');
  select.innerHTML = '<option value="">Selecione uma sugestão…</option>' + candidates.map((candidate, index) => {
    const period = candidate.source_period === 'd0' ? 'MCC D0 · parcial' : 'MCC D−1';
    return `<option value="${index}">${esc(candidate.mcc_campaign_name)} · ${period} · ${money(candidate.mcc_value_brl, 'BRL')} · diferença ${money(candidate.difference_brl, 'BRL')}</option>`;
  }).join('');
  select.value = '';
  root.querySelector('#billingManualMccMatchDetails').textContent = 'Selecione uma sugestão para revisar os detalhes.';
  root.querySelector('#billingManualMccMatchConfirm').disabled = true;
  root.querySelector('#billingManualMccMatchConfirm').textContent = 'Vincular à campanha';
  root.querySelector('#billingManualMccMatchNote').textContent = 'Ao vincular, o valor manual permanece e o agregado MCC correspondente é reduzido para evitar contagem duplicada. A conversão inteira exibida no D0 pode confirmar o vínculo; isso não significa que o pagamento foi recebido. Um D−1 posterior pode atualizar a confirmação.';
  root.querySelector('#billingManualMccMatchDialog').showModal();
  select.focus();
}

function openGuruMediaMccMatchDialog(root, sale, toast) {
  const candidates = (root.__billing?.guruMediaMccMatchCandidates || []).filter(item => item.sale_id === sale.sale_id);
  if (!candidates.length) { toast('Nenhuma sugestão compatível está disponível. Atualize o Faturamento e tente novamente.', true); return; }
  root.dataset.mccMatchMode = 'gurumedia';
  root.dataset.guruMccSaleId = sale.sale_id;
  root.__guruMediaMccMatchCandidates = candidates;
  root.querySelector('#billingManualMccMatchTitle').textContent = 'Revisar vínculo da venda GuruMedia';
  root.querySelector('#billingManualMccMatchSale').textContent = `${sale.product || 'Produto não identificado'} · venda ${displayDate(sale.sale_date)} · comissão ${sale.value_usd != null ? money(sale.value_usd, 'USD') : money(sale.value_brl, 'BRL')}`;
  const select = root.querySelector('#billingManualMccMatchCandidate');
  select.innerHTML = '<option value="">Selecione uma sugestão…</option>' + candidates.map((candidate, index) => {
    const period = candidate.source_period === 'd0' ? 'Google Ads D0 · parcial' : candidate.source_period === 'd1' ? 'Google Ads D−1' : 'MCC';
    return `<option value="${index}">${esc(candidate.campaign_name)} · conta ${esc(candidate.account || 'não identificada')} · ${displayDate(candidate.date)} · ${candidate.conversion_count_before} conversão(ões) · ${period}</option>`;
  }).join('');
  select.value = '';
  root.querySelector('#billingManualMccMatchDetails').textContent = 'Selecione uma sugestão para revisar os detalhes.';
  root.querySelector('#billingManualMccMatchNote').textContent = 'Este vínculo é confirmado manualmente e fica registrado para sobreviver a novas importações. A comissão GuruMedia permanece como venda financeira; o valor agregado Google Ads não é contado novamente nem repartido entre conversões residuais. O vínculo não confirma pagamento.';
  const confirm = root.querySelector('#billingManualMccMatchConfirm');
  confirm.textContent = 'Confirmar vínculo';
  confirm.disabled = true;
  root.querySelector('#billingManualMccMatchDialog').showModal();
  select.focus();
}

function updateManualMccMatchDetails(root) {
  const select = root.querySelector('#billingManualMccMatchCandidate');
  const candidate = root.__manualMccMatchCandidates?.[Number(select.value)];
  const details = root.querySelector('#billingManualMccMatchDetails');
  const confirm = root.querySelector('#billingManualMccMatchConfirm');
  if (!candidate || select.value === '') {
    details.textContent = 'Selecione uma sugestão para revisar os detalhes.';
    confirm.disabled = true;
    return;
  }
  const period = candidate.source_period === 'd0' ? 'MCC D0 (captura parcial)' : 'MCC D−1 (fechamento)';
  details.innerHTML = `<div><span>Campanha MCC</span><strong>${esc(candidate.mcc_campaign_name)}</strong></div><div><span>Conta e data</span><strong>${esc(candidate.account)} · ${displayDate(candidate.date)}</strong></div><div><span>Valor manual</span><strong>${money(candidate.manual_value_brl, 'BRL')}</strong></div><div><span>Valor MCC equivalente em R$</span><strong>${money(candidate.mcc_value_brl, 'BRL')}</strong></div><div><span>Diferença</span><strong>${money(candidate.difference_brl, 'BRL')} (tolerância ${money(candidate.tolerance_brl, 'BRL')})</strong></div><div><span>Origem da evidência</span><strong>${period}</strong></div>`;
  confirm.disabled = false;
}

function updateGuruMediaMccMatchDetails(root) {
  const select = root.querySelector('#billingManualMccMatchCandidate');
  const candidate = root.__guruMediaMccMatchCandidates?.[Number(select.value)];
  const details = root.querySelector('#billingManualMccMatchDetails');
  const confirm = root.querySelector('#billingManualMccMatchConfirm');
  if (!candidate || select.value === '') {
    details.textContent = 'Selecione uma sugestão para revisar os detalhes.';
    confirm.disabled = true;
    return;
  }
  const period = candidate.source_period === 'd0' ? 'Google Ads D0 · captura parcial' : candidate.source_period === 'd1' ? 'Google Ads D−1 · fechamento' : 'Agregado MCC';
  const saleValue = candidate.sale_value_usd != null ? money(candidate.sale_value_usd, 'USD') : money(candidate.sale_value_brl, 'BRL');
  const mccValue = candidate.mcc_value_usd != null ? money(candidate.mcc_value_usd, 'USD')
    : candidate.mcc_value_brl != null ? money(candidate.mcc_value_brl, 'BRL') : 'valor agregado indisponível';
  const dateNote = candidate.date_basis === 'account_time_zone'
    ? `Data comparada no fuso da conta (${candidate.time_zone}).`
    : `O fuso da conta não foi encontrado; a sugestão compara a data brasileira da venda com o agregado, no intervalo de ±1 dia (${candidate.event_date} → ${displayDate(candidate.date)}).`;
  const amountNote = candidate.amount_comparable
    ? `O valor unitário coincide dentro da tolerância configurada (${money(candidate.amount_difference, candidate.amount_currency)} de diferença).`
    : candidate.conversion_count_before > 1
      ? 'O agregado contém várias conversões; o valor total não identifica o valor desta conversão individual.'
      : 'Não foi possível comparar valores individuais com segurança.';
  details.innerHTML = `<div><span>Campanha Google Ads</span><strong>${esc(candidate.campaign_name)}</strong></div><div><span>Conta e data do agregado</span><strong>${esc(candidate.account || 'não identificada')} · ${displayDate(candidate.date)}</strong></div><div><span>Comissão GuruMedia</span><strong>${esc(saleValue)}</strong></div><div><span>Valor reportado no agregado</span><strong>${esc(mccValue)}</strong></div><div><span>Conversões residuais</span><strong>${esc(candidate.conversion_count_before)} · ${esc(period)}</strong></div><div><span>Critérios da sugestão</span><strong>${esc(dateNote)} ${esc(amountNote)}</strong></div>`;
  confirm.disabled = false;
}

async function confirmManualMccMatch(root, toast) {
  const select = root.querySelector('#billingManualMccMatchCandidate');
  const candidate = root.__manualMccMatchCandidates?.[Number(select.value)];
  const button = root.querySelector('#billingManualMccMatchConfirm');
  if (!candidate || select.value === '' || typeof root.__linkManualSaleToMcc !== 'function') return;
  button.disabled = true;
  try {
    const sale = await root.__linkManualSaleToMcc({ sourceSaleId:root.dataset.manualMccMatchSaleId, campaignId:candidate.mcc_campaign_id });
    markOverviewConsolidationPending(root);
    root.querySelector('#billingManualMccMatchDialog').close();
    invalidateMonthNavigation(root);
    await refresh(root);
    const source = sale?.conciliacao_origem;
    toast(source === 'mcc_d0'
      ? 'Venda vinculada e confirmada pela captura MCC D0. O status de pagamento foi preservado.'
      : source === 'mcc_d1'
        ? 'Venda vinculada e confirmada pela MCC D−1. O status de pagamento foi preservado.'
        : 'Venda vinculada à campanha da MCC; a confirmação será atualizada pela próxima importação.');
  } catch (error) {
    toast(error.message, true);
  } finally {
    button.disabled = false;
  }
}

async function confirmGuruMediaMccMatch(root, toast) {
  const select = root.querySelector('#billingManualMccMatchCandidate');
  const candidate = root.__guruMediaMccMatchCandidates?.[Number(select.value)];
  const button = root.querySelector('#billingManualMccMatchConfirm');
  if (!candidate || select.value === '' || typeof root.__linkGuruMediaSaleToMcc !== 'function') return;
  button.disabled = true;
  try {
    await root.__linkGuruMediaSaleToMcc({ saleId:root.dataset.guruMccSaleId, aggregateSaleId:candidate.aggregate_sale_id });
    markOverviewConsolidationPending(root);
    root.querySelector('#billingManualMccMatchDialog').close();
    invalidateMonthNavigation(root);
    await refresh(root);
    toast('Venda GuruMedia vinculada. A comissão permanece no Faturamento e o agregado Google Ads não contará esse valor de novo. O pagamento continua pendente.');
  } catch (error) {
    toast(error.message, true);
  } finally {
    button.disabled = false;
  }
}

function openPaymentStatusDialog(root, sale) {
  const dialog = root.querySelector('#billingPaymentStatusDialog');
  const currentStatus = Domain.BILLING_STATUSES[sale.payment_status] || Domain.BILLING_STATUSES.unknown;
  root.dataset.paymentStatusSaleId = sale.sale_id;
  dialog.querySelector('#billingPaymentStatusTitle').textContent = sale.product || 'Venda';
  dialog.querySelector('#billingPaymentStatusCurrent').textContent = `Status atual: ${currentStatus}. Escolha uma opção; a alteração será salva imediatamente.`;
  const options = dialog.querySelector('#billingPaymentStatusOptions');
  options.innerHTML = Domain.BILLING_MANUAL_STATUS_OPTIONS.map(status => {
    const selected = status === sale.payment_status;
    return `<button class="billing-payment-option billing-status-${esc(status)}${selected ? ' selected' : ''}" data-payment-status-choice="${esc(status)}" type="button" aria-pressed="${selected}">${esc(Domain.BILLING_STATUSES[status])}</button>`;
  }).join('');
  dialog.showModal();
  options.querySelector('.selected')?.focus();
}

async function savePaymentStatus(button, root, toast) {
  const dialog = root.querySelector('#billingPaymentStatusDialog');
  const saleId = root.dataset.paymentStatusSaleId;
  const paymentStatus = button.dataset.paymentStatusChoice;
  if (!saleId || !Domain.BILLING_MANUAL_STATUS_OPTIONS.includes(paymentStatus)) return;
  button.disabled = true;
  try {
    await Storage.updateSale(saleId, { payment_status:paymentStatus }, 'payment_status_changed');
    dialog.close();
    await refresh(root);
    toast(`Status do pagamento: ${Domain.BILLING_STATUSES[paymentStatus]}`);
  } catch (error) {
    toast(error.message, true);
  } finally {
    button.disabled = false;
  }
}

async function toggleAudit(root, saleId, button) {
  const panel = root.querySelector(`#billingAudit-${CSS.escape(saleId)}`);
  if (!panel) return;
  if (!panel.classList.contains('hidden')) { panel.classList.add('hidden'); return; }
  const records = await Storage.listAudit(saleId);
  panel.innerHTML = records.length ? records.map(record => `<div><b>${esc(record.action)}</b> · ${new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(record.created_at))}${record.changes?.length ? `<ul>${record.changes.map(change => `<li>${esc(change.field)}: ${esc(JSON.stringify(change.old_value))} → ${esc(JSON.stringify(change.new_value))}</li>`).join('')}</ul>` : ''}</div>`).join('') : '<span>Sem eventos de auditoria.</span>';
  panel.classList.remove('hidden');
  button.setAttribute('aria-expanded', 'true');
}

function openSaleModal(root, sale = null) {
  const modal = root.querySelector('#billingModal'), form = root.querySelector('#billingForm');
  form.reset();
  form.dataset.sourceSaleRef = '';
  form.dataset.mccAggregateCorrection = '';
  delete form.dataset.mccOriginalPlatform;
  delete form.dataset.mccOriginalValueBrl;
  delete form.dataset.mccOriginalValueUsd;
  form.classList.remove('billing-mcc-correction');
  root.querySelector('#billingValueBrlLabel').textContent = 'Comissão (R$)';
  root.querySelector('#billingValueUsdLabel').textContent = 'Comissão (US$)';
  for (const field of form.querySelectorAll('input, textarea, select')) field.disabled = false;
  const sourceLinked = sale?.source === 'hub_manual_capture' && sale.source_ref;
  const mccAggregate = sale?.source === 'mcc_conversion_aggregate';
  root.querySelector('#billingSourceCorrectionNotice').classList.toggle('hidden', !sourceLinked);
  root.querySelector('#billingMccCorrectionNotice').classList.toggle('hidden', !mccAggregate);
  for (const id of ['billingSourceCampaignField','billingSourceCountryField','billingSourceTimeField']) root.querySelector(`#${id}`).classList.toggle('hidden', !sourceLinked);
  if (sourceLinked) {
    form.dataset.sourceSaleRef = sale.source_ref;
    const options = root.__getManualSaleEditData?.() || {};
    const campaigns = Array.isArray(options.campaigns) ? options.campaigns : [];
    const countries = Array.isArray(options.countries) ? options.countries : [];
    form.__manualSaleCampaigns = campaigns;
    form.elements.source_campaign_id.innerHTML = campaigns.map(item => `<option value="${esc(item.id)}">${esc(item.nome_exibicao || item.nome_mcc || item.id)}${item.conta_id || item.conta_sufixo ? ` · conta ${esc(item.conta_id || item.conta_sufixo)}` : ''}</option>`).join('');
    form.elements.source_country_code.innerHTML = countries.map(item => `<option value="${esc(item.code)}">${esc(item.name)} · ${esc(item.code)}</option>`).join('');
    for (const field of form.querySelectorAll('input, textarea, select')) {
      if (!['sale_id','sale_date','product','platform','value_brl','source_campaign_id','source_country_code','source_sale_time'].includes(field.name)) field.disabled = true;
    }
    form.elements.value_brl.required = true;
    form.elements.source_campaign_id.required = true;
    form.elements.source_country_code.required = true;
    form.elements.account.readOnly = true;
  } else {
    form.elements.value_brl.required = false;
    form.elements.source_campaign_id.required = false;
    form.elements.source_country_code.required = false;
    form.elements.account.readOnly = false;
  }
  if (mccAggregate) {
    form.dataset.mccAggregateCorrection = 'true';
    form.dataset.mccOriginalPlatform = sale.platform || '';
    form.dataset.mccOriginalValueBrl = sale.value_brl ?? '';
    form.dataset.mccOriginalValueUsd = sale.value_usd ?? '';
    form.classList.add('billing-mcc-correction');
    root.querySelector('#billingValueBrlLabel').textContent = 'Valor da conversão (R$)';
    root.querySelector('#billingValueUsdLabel').textContent = 'Valor da conversão (US$)';
    for (const field of form.querySelectorAll('input, textarea, select')) field.disabled = true;
    const originalCurrency = sale.value_brl != null && sale.value_usd == null ? 'BRL'
      : sale.value_usd != null && sale.value_brl == null ? 'USD' : 'unknown';
    form.dataset.mccCorrectionCurrency = originalCurrency;
    form.dataset.mccCampaignId = sale.campaign_id || '';
    form.dataset.mccSourceDate = sale.sale_date || '';
    form.dataset.mccSourcePeriod = sale.source_period || '';
    form.elements.value_brl.disabled = originalCurrency === 'USD';
    form.elements.value_usd.disabled = originalCurrency === 'BRL';
    form.elements.platform.disabled = false;
  }
  form.elements.sale_id.value = sale?.sale_id || '';
  form.elements.sale_date.value = displayDate(sale?.sale_date || today());
  for (const field of ['product', 'platform', 'commission_type', 'account', 'notes']) form.elements[field].value = sale?.[field] || '';
  if (sourceLinked) {
    form.elements.source_campaign_id.value = sale.campaign_id || '';
    form.elements.source_country_code.value = sale.country_code || 'ZZ';
    form.elements.source_sale_time.value = sale.sale_time || '';
    const campaign = form.__manualSaleCampaigns?.find(item => item.id === form.elements.source_campaign_id.value);
    if (campaign) form.elements.account.value = campaign.conta_id || campaign.conta_sufixo || '';
  } else {
    form.elements.source_campaign_id.value = '';
    form.elements.source_country_code.value = '';
    form.elements.source_sale_time.value = '';
  }
  form.elements.value_brl.value = sale?.value_brl ?? '';
  form.elements.value_usd.value = sale?.value_usd ?? '';
  form.elements.payment_status.value = sale?.payment_status || 'unknown';
  form.elements.payment_date.value = '';
  root.querySelector('#billingModalTitle').textContent = sale ? `${mccAggregate ? 'Editar agregado MCC' : sourceLinked ? 'Editar lançamento provisório' : 'Editar venda'} · ${sale.product}` : 'Nova venda';
  form.querySelector('[type="submit"]').textContent = mccAggregate ? 'Salvar agregado' : sourceLinked ? 'Salvar lançamento' : 'Salvar venda';
  modal.classList.remove('hidden');
  (mccAggregate ? form.elements.platform : form.elements.sale_date).focus();
}

function closeSaleModal(root) { root.querySelector('#billingModal').classList.add('hidden'); }

function openMovementModal(root, sale, type) {
  const modal = root.querySelector('#billingMovementModal'), form = root.querySelector('#billingMovementForm');
  form.reset();
  form.elements.sale_id.value = sale.sale_id;
  form.elements.type.value = type;
  form.elements.effective_date.value = displayDate(today());
  form.elements.value_brl.value = sale.value_brl ?? '';
  form.elements.value_usd.value = sale.value_usd ?? '';
  root.querySelector('#billingMovementTitle').textContent = `${type === 'refund' ? 'Registrar reembolso' : 'Registrar recebimento'} · ${sale.product}`;
  modal.classList.remove('hidden');
  form.elements.effective_date.focus();
}

function closeMovementModal(root) { root.querySelector('#billingMovementModal').classList.add('hidden'); }

async function saveSaleForm(event, root, toast) {
  event.preventDefault();
  const form = event.currentTarget;
  try {
    if (form.dataset.mccAggregateCorrection === 'true') {
      const values = {};
      for (const [field, input] of [['value_brl', form.elements.value_brl], ['value_usd', form.elements.value_usd]]) {
        if (input.disabled) continue;
        const value = parseAmount(input.value);
        const originalText = form.dataset[field === 'value_brl' ? 'mccOriginalValueBrl' : 'mccOriginalValueUsd'];
        const original = originalText === '' ? null : Number(originalText);
        if (!Object.is(value, original)) values[field] = value;
      }
      const hasBrl = typeof values.value_brl === 'number', hasUsd = typeof values.value_usd === 'number';
      const platform = form.elements.platform.value.trim();
      const platformChanged = platform !== form.dataset.mccOriginalPlatform;
      if (!Object.keys(values).length && !platformChanged) {
        closeSaleModal(root);
        toast('Nenhuma alteração foi feita.');
        return;
      }
      if (form.dataset.mccCorrectionCurrency === 'unknown' && hasBrl && hasUsd) {
        throw new Error('Como a moeda original não está identificada, informe o valor em apenas uma moeda.');
      }
      const update = root.__updateMccConversionValues;
      if (Object.keys(values).length && typeof update === 'function') {
        await update({saleId:form.elements.sale_id.value, campaignId:form.dataset.mccCampaignId, date:form.dataset.mccSourceDate, period:form.dataset.mccSourcePeriod, originalCurrency:form.dataset.mccCorrectionCurrency, values, ...(platformChanged ? {platform} : {})});
      } else await Storage.updateMccConversionValues(form.elements.sale_id.value, values, platformChanged ? {platform} : {});
      if (Object.keys(values).length) markOverviewConsolidationPending(root);
      closeSaleModal(root);
      if (Object.keys(values).length) invalidateMonthNavigation(root);
      toast(Object.keys(values).length
        ? 'Agregado MCC atualizado no Faturamento e na base compartilhada; Visão Geral, Controle Macro, relatórios e páginas de produto foram atualizados. A plataforma manual foi preservada nas próximas sincronizações.'
        : 'Plataforma atualizada e registrada no Histórico; será preservada nas próximas sincronizações MCC.');
      await refresh(root);
      return;
    }
    const sourceSaleRef = form.dataset.sourceSaleRef;
    if (sourceSaleRef) {
      const saleDate = Domain.parseBrazilianDate(form.elements.sale_date.value);
      if (!saleDate) throw new Error('A data da venda deve estar no formato dia/mês/ano.');
      const valueBrl = parseAmount(form.elements.value_brl.value);
      if (valueBrl == null || valueBrl <= 0) throw new Error('Informe um valor em reais maior que zero.');
      if (typeof root.__updateManualSale !== 'function') throw new Error('A atualização do lançamento original não está disponível nesta tela.');
      await root.__updateManualSale({ sourceSaleId:sourceSaleRef, data:saleDate, hora:form.elements.source_sale_time.value, campanha_id:form.elements.source_campaign_id.value, pais_codigo:form.elements.source_country_code.value, produto:form.elements.product.value, plataforma:form.elements.platform.value, valor_brl:valueBrl });
      markOverviewConsolidationPending(root);
      closeSaleModal(root);
      invalidateMonthNavigation(root);
      toast('Lançamento atualizado na base e no Faturamento; os cálculos vinculados foram sincronizados. Recebimentos e reembolsos foram preservados.');
      await refresh(root);
      return;
    }
    const saleDate = Domain.parseBrazilianDate(form.elements.sale_date.value);
    if (!saleDate) throw new Error('A data da venda deve estar no formato dia/mês/ano.');
    const paymentDateText = form.elements.payment_date.value.trim();
    const paymentDate = paymentDateText ? Domain.parseBrazilianDate(paymentDateText) : null;
    if (paymentDateText && !paymentDate) throw new Error('A data de pagamento deve estar no formato dia/mês/ano.');
    const input = {
      sale_date: saleDate,
      product: form.elements.product.value,
      platform: form.elements.platform.value,
      commission_type: form.elements.commission_type.value,
      account: form.elements.account.value,
      value_brl: parseAmount(form.elements.value_brl.value),
      value_usd: parseAmount(form.elements.value_usd.value),
      payment_status: form.elements.payment_status.value,
      notes: form.elements.notes.value,
    };
    if (input.value_brl == null && input.value_usd == null) throw new Error('Informe a comissão em pelo menos uma moeda.');
    const existingId = form.elements.sale_id.value;
    let sale;
    let action = 'sale_created';
    let overviewRelevantChange = false;
    if (existingId) {
      const previous = (await Storage.salesByIds([existingId]))[0];
      action = previous?.payment_status !== input.payment_status ? 'payment_status_changed' : (previous?.value_brl !== input.value_brl || previous?.value_usd !== input.value_usd) ? 'financial_value_corrected' : 'sale_updated';
      overviewRelevantChange = Boolean(previous?.campaign_id) && ['sale_date', 'product', 'account', 'value_brl', 'value_usd', 'active'].some(field => !Object.is(previous?.[field] ?? null, input[field] ?? null));
      sale = await Storage.updateSale(existingId, input, action);
    } else sale = await Storage.createSale({ ...input, source:'manual', confirmation_status:'manual' });
    if (!existingId) overviewRelevantChange = Boolean(sale?.campaign_id);
    if (sale.payment_status === 'paid' && paymentDate) {
      const knownMovements = await Storage.movementsForSales([sale.sale_id]);
      const duplicate = knownMovements.some(move => move.type === 'receipt' && move.effective_date === paymentDate && move.value_brl === sale.value_brl && move.value_usd === sale.value_usd);
      if (!duplicate) await Storage.createMovement({ sale_id: sale.sale_id, type: 'receipt', effective_date: paymentDate, value_brl: sale.value_brl, value_usd: sale.value_usd, source: 'manual', notes: 'Data de pagamento informada no cadastro da venda.' });
    }
    let accountTraceError = null;
    try { await root.__onManualSaleSaved?.(sale); } catch (error) { accountTraceError = error; }
    if (overviewRelevantChange) markOverviewConsolidationPending(root);
    closeSaleModal(root);
    invalidateMonthNavigation(root);
    toast(accountTraceError
      ? `Venda salva, mas não foi possível atualizar o rastreamento da conta agora: ${accountTraceError.message}. A sincronização será tentada novamente quando a tela for aberta.`
      : existingId ? 'Venda atualizada.' : 'Venda adicionada.', Boolean(accountTraceError));
    await refresh(root);
  } catch (error) { toast(error.message, true); }
}

async function saveMovementForm(event, root, toast) {
  event.preventDefault();
  const form = event.currentTarget;
  try {
    const dateText = form.elements.effective_date.value.trim();
    const effectiveDate = dateText ? Domain.parseBrazilianDate(dateText) : null;
    if (dateText && !effectiveDate) throw new Error('A data efetiva deve estar no formato dia/mês/ano.');
    await Storage.createMovement({
      sale_id: form.elements.sale_id.value,
      type: form.elements.type.value,
      effective_date: effectiveDate,
      value_brl: parseAmount(form.elements.value_brl.value),
      value_usd: parseAmount(form.elements.value_usd.value),
      source: 'manual',
      notes: form.elements.notes.value,
    });
    closeMovementModal(root);
    invalidateMonthNavigation(root);
    toast('Movimento financeiro registrado.');
    await refresh(root);
  } catch (error) { toast(error.message, true); }
}
