import * as Domain from './personal-finance-domain.mjs?v=39';
import * as Storage from './personal-finance-storage.mjs?v=29';
import { subscribeToPersonalFinanceUpdates } from './personal-finance-sync.mjs?v=1';

const esc = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[character]);
const localMonth = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
const localDayKey = date => `${localMonth(date)}-${String(date.getDate()).padStart(2, '0')}`;
const isNubankCardCategory = Domain.isNubankCardCategory;
const plannedAmountForEntry = entry => isNubankCardCategory(entry) ? Domain.cardDebtAmount(entry) : entry?.planned_amount ?? (Domain.isLunchDinnerCategory(entry) ? Domain.LUNCH_DINNER_MONTHLY_BUDGET : null);
const actualAmountForEntry = entry => isNubankCardCategory(entry) ? Domain.cardPaymentAmount(entry) : entry?.actual_amount;
const shiftMonth = (monthKey, delta) => {
  const [year, month] = monthKey.split('-').map(Number);
  const date = new Date(year, month - 1 + delta, 1);
  return localMonth(date);
};
const monthName = monthKey => {
  const [year, month] = monthKey.split('-').map(Number);
  return new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(new Date(year, month - 1, 1));
};
const quarterMonthLabel = monthKey => {
  const [year, month] = monthKey.split('-').map(Number);
  return `${['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][month - 1]}/${year}`;
};
const weeklyCategoryPeriod = (name, monthKeys) => {
  const match = String(name || '').match(/\bsemana\s*(\d+)\b/i);
  if (!match) return '';
  const weekNumber = Number(match[1]);
  const dateParts = isoDate => {
    const [, month, day] = isoDate.split('-');
    return { month, day };
  };
  const periods = monthKeys.map(monthKey => {
    const label = quarterMonthLabel(monthKey);
    const range = Domain.monthWeekRange(monthKey, weekNumber);
    if (!range) return `${label}: sem ocorrência`;
    const start = dateParts(range.start_date), end = dateParts(range.end_date);
    return `${label}: ${start.day}/${start.month}–${end.day}/${end.month}`;
  });
  if (monthKeys.length === 1) {
    const range = Domain.monthWeekRange(monthKeys[0], weekNumber);
    return range
      ? `<small class="pf-week-range">Período: ${range.start_date.split('-').reverse().join('/')}–${range.end_date.split('-').reverse().join('/')}</small>`
      : `<small class="pf-week-range is-empty">Semana ${weekNumber} sem ocorrência em ${esc(monthName(monthKeys[0]))}</small>`;
  }
  return `<small class="pf-week-range">Datas: ${periods.join(' · ')}</small>`;
};
const amount = value => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(value || 0));
const money = (value, code) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: code, minimumFractionDigits: 2 }).format(Number(value || 0));
const usdClass = code => code === 'USD' ? 'pf-money-usd' : '';
const quickPayCategoryNames = new Set(['das', 'agua', 'energia', 'internet', 'academia', 'aluguel']);
const normalizeExpenseCategoryName = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
const monthlyDueDays = new Map([['aluguel', 24], ['internet', 10], ['energia', 16]]);
const isQuickPayCategory = value => quickPayCategoryNames.has(normalizeExpenseCategoryName(value));
const quickPayButtonMarkup = (entry, planned, editable) => {
  if (!entry || !isQuickPayCategory(entry.category_name)) return '';
  const isPayable = planned != null && planned > 0;
  const isPaid = isPayable && entry.actual_amount != null && entry.actual_amount >= planned;
  const title = isPaid ? 'Valor planejado já lançado como pago' : !editable ? 'Só é possível marcar despesas do mês atual como pagas' : !isPayable ? 'Informe um valor planejado maior que zero antes de marcar esta despesa como paga' : `Lançar ${money(planned, entry.currency)} como gasto pago`;
  const label = isPaid ? `Pagamento de ${entry.category_name} registrado` : `Marcar ${entry.category_name} como pago`;
  return `<button class="pf-icon-button pf-mark-paid${isPaid ? ' is-paid' : ''}" type="button" data-action="mark-expense-paid" data-id="${esc(entry.entry_id)}" title="${esc(title)}" aria-label="${esc(label)}" ${isPaid || !editable || !isPayable ? 'disabled' : ''}>${isPaid ? 'Pago' : 'Pagar'}</button>`;
};
const dailyBudgetTarget = pace => pace ? `<span class="pf-budget-target"><small>${pace.period === 'week' ? 'Meta da semana' : 'Meta de gasto'} até dia ${pace.elapsedDays} (${pace.elapsedDays}/${pace.daysInMonth} dias)</small><strong>${money(pace.expectedToDate, 'BRL')}</strong></span>` : '';
const newId = prefix => `${prefix}:${globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`}`;
const parseAmount = value => {
  const text = String(value ?? '').trim();
  if (!text) return null;
  const normalized = text.includes(',') ? text.replaceAll('.', '').replace(',', '.') : text;
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed < 0) throw new Error('Informe um valor válido maior ou igual a zero.');
  return Math.round((parsed + Number.EPSILON) * 100) / 100;
};

export async function mount({ root, toast = () => {}, now = new Date() }) {
  if (!root) throw new Error('Raiz do Controle de gastos não encontrada.');
  const state = { monthKey: localMonth(now), viewMode: 'month', periodMonthCount:Domain.DEFAULT_CONSOLIDATED_MONTH_COUNT, month: null, periodMonths: [], currentMonthSnapshot:null, monthlyOpenDebts:null, entries: [], debts: [], funds: [], reserveSummary:null, globalExpenseTotals:null, latestExpenseMonthKey:null, groups: [], categories: [], busy: false, refreshPending:false };
  let renderedDailyPaceDay = localDayKey(new Date());
  let dailyPaceRefreshTimer = null;

  async function initializeLunchDinnerBudget(periodMonths, categories) {
    const now = new Date();
    const currentMonthKey = localMonth(now);
    const currentMonth = periodMonths.find(period => period.month?.month_key === currentMonthKey);
    if (!currentMonth) return false;
    const categoryIndex = categories.findIndex(Domain.isLunchDinnerCategory);
    const category = categories[categoryIndex];
    if (!category || category.default_plan === Domain.LUNCH_DINNER_MONTHLY_BUDGET) return false;
    const entry = currentMonth?.entries.find(row => row.category_id === category.category_id);
    if (entry && entry.planned_amount !== Domain.LUNCH_DINNER_MONTHLY_BUDGET) {
      const updatedEntry = { ...entry, planned_amount:Domain.LUNCH_DINNER_MONTHLY_BUDGET };
      await Storage.saveEntry(updatedEntry);
      currentMonth.entries = currentMonth.entries.map(row => row.entry_id === entry.entry_id ? updatedEntry : row);
    }
    const updatedCategory = { ...category, default_plan:Domain.LUNCH_DINNER_MONTHLY_BUDGET };
    await Storage.saveCategory(updatedCategory);
    categories[categoryIndex] = updatedCategory;
    return true;
  }

  async function loadMonth({ createCurrent = false } = {}) {
    state.busy = true;
    try {
      if (createCurrent && !(await Storage.readMonth(state.monthKey)).month) await Storage.createMonth({ monthKey: state.monthKey, planSource: 'defaults' });
      const monthKeys = state.viewMode === 'quarter'
        ? Domain.quarterPeriod(state.monthKey).monthKeys
        : state.viewMode === 'consolidated' ? Domain.consolidatedPeriod(state.monthKey, state.periodMonthCount).monthKeys : [state.monthKey];
      const currentMonthKey = localMonth(new Date());
      const reserveThroughMonthKey = currentMonthKey;
      const [periodMonths, currentMonthSnapshot, groups, categories, reserveLedger, initialExpenseTotals, latestExpenseMonthKey] = await Promise.all([
        Promise.all(monthKeys.map(key => Storage.readMonth(key))),
        monthKeys.includes(currentMonthKey) ? Promise.resolve(null) : Storage.readMonth(currentMonthKey),
        Storage.listGroups(),
        Storage.listCategories(),
        Storage.readReserveLedger(reserveThroughMonthKey, { includeFutureFunds:true }),
        Storage.readGlobalExpenseTotals(),
        state.viewMode === 'consolidated' ? Storage.latestExpenseMonthWithValues() : Promise.resolve(null),
      ]);
      const lunchBudgetInitialized = await initializeLunchDinnerBudget(periodMonths, categories);
      const currentMonthData = currentMonthSnapshot || periodMonths[monthKeys.indexOf(currentMonthKey)] || null;
      const todayDate = new Date(), todayKey = localDayKey(todayDate);
      const needsMealTargets = currentMonthData?.month && currentMonthData.month.daily_actual_targets_applied_on !== todayKey;
      const needsWeekTargets = currentMonthData?.month && currentMonthData.month.weekly_actual_targets_applied_on !== todayKey;
      if (currentMonthData?.month && (needsMealTargets || needsWeekTargets)) {
        const targetEntries = Domain.dailyActualTargetUpdates(currentMonthData.entries, currentMonthKey, todayDate, { includeMeals:needsMealTargets, includeWeeks:needsWeekTargets });
        const targetResult = await Storage.applyDailyActualTargets({ monthKey:currentMonthKey, dayKey:todayKey, entries:targetEntries, applyMeals:needsMealTargets, applyWeeks:needsWeekTargets });
        currentMonthData.month = targetResult.month;
        if (targetResult.applied && targetResult.entries.length) {
          const updatedById = new Map(targetResult.entries.map(entry => [entry.entry_id, entry]));
          currentMonthData.entries = currentMonthData.entries.map(entry => updatedById.get(entry.entry_id) || entry);
        }
      }
      const nextMonthKey=shiftMonth(currentMonthKey,1),firstWeek=Domain.monthWeekRange(nextMonthKey,1);
      const nextMonthData=periodMonths.find(period=>period.month?.month_key===nextMonthKey) || (todayKey>=firstWeek.start_date && todayKey<`${nextMonthKey}-01` ? await Storage.readMonth(nextMonthKey) : null);
      let earlyWeekChanged=false;
      if(nextMonthData?.month && todayKey>=firstWeek.start_date && todayKey<`${nextMonthKey}-01` && nextMonthData.month.weekly_actual_targets_applied_on!==todayKey){
        const entries=Domain.dailyActualTargetUpdates(nextMonthData.entries,nextMonthKey,todayDate,{includeMeals:false,includeWeeks:true});
        const result=await Storage.applyDailyActualTargets({monthKey:nextMonthKey,dayKey:todayKey,entries,applyMeals:false,applyWeeks:true});
        nextMonthData.month=result.month;
        if(result.applied&&result.entries.length){const updated=new Map(result.entries.map(entry=>[entry.entry_id,entry]));nextMonthData.entries=nextMonthData.entries.map(entry=>updated.get(entry.entry_id)||entry);earlyWeekChanged=true}
      }
      const globalExpenseTotals=earlyWeekChanged || (currentMonthData?.month && (needsMealTargets || needsWeekTargets)) ? await Storage.readGlobalExpenseTotals() : initialExpenseTotals;
      state.periodMonths = periodMonths;
      state.currentMonthSnapshot = currentMonthData;
      state.month = state.viewMode === 'month' ? periodMonths[0]?.month || null : null;
      state.entries = periodMonths.flatMap(period => period.entries);
      state.debts = state.viewMode === 'month' ? periodMonths[0]?.debts || [] : [];
      state.reserveSummary = Domain.summarizeGlobalReserve(reserveLedger.entries, reserveLedger.funds, reserveThroughMonthKey, { includeFutureActual:true, includeFutureContributions:true });
      state.globalExpenseTotals = globalExpenseTotals;
      state.monthlyOpenDebts = Domain.summarizeMonthlyOpenDebts(state.currentMonthSnapshot?.entries || [], state.currentMonthSnapshot?.debts || [], globalExpenseTotals || {});
      state.latestExpenseMonthKey = latestExpenseMonthKey;
      const monthFunds = state.viewMode === 'month' ? periodMonths[0]?.funds || [] : [];
      state.funds = state.viewMode === 'month'
        ? [...monthFunds.filter(fund => fund.type === 'available'), ...(state.reserveSummary?.contributions || [])]
        : [];
      Object.assign(state, { groups, categories });
      render();
      if (lunchBudgetInitialized) toast(`Orçamento mensal de almoço e janta definido em ${money(Domain.LUNCH_DINNER_MONTHLY_BUDGET, 'BRL')}. O acompanhamento considera o ritmo diário.`);
    } finally {
      state.busy = false;
      scheduleExternalRefresh();
    }
  }

  let externalRefreshTimer = null;
  function scheduleExternalRefresh() {
    if (!state.refreshPending || !root.isConnected) return;
    if (state.busy || root.querySelector('[data-entry-id][data-entry-field]:focus')) return;
    state.refreshPending = false;
    if (externalRefreshTimer != null) clearTimeout(externalRefreshTimer);
    externalRefreshTimer = setTimeout(() => {
      externalRefreshTimer = null;
      loadMonth().catch(error => toast(error.message || 'Não foi possível atualizar esta aba com os lançamentos mais recentes.', true));
    }, 60);
  }
  const unsubscribeFinanceUpdates = subscribeToPersonalFinanceUpdates(() => {
    state.refreshPending = true;
    scheduleExternalRefresh();
  });
  root.addEventListener('focusout', event => {
    if (event.target.matches?.('[data-entry-id][data-entry-field]')) scheduleExternalRefresh();
  });

  function consolidatedMonthLimit() {
    const latest = state.latestExpenseMonthKey;
    if (!latest || latest < state.monthKey) return 12;
    const [startYear, startMonth] = state.monthKey.split('-').map(Number);
    const [endYear, endMonth] = latest.split('-').map(Number);
    const span = (endYear - startYear) * 12 + endMonth - startMonth + 1;
    return Math.max(12, Math.min(Domain.MAX_CONSOLIDATED_MONTH_COUNT, span));
  }

  function startConsolidatedAtCurrentMonth() {
    state.monthKey = localMonth(new Date());
    state.periodMonthCount = Math.max(Domain.MIN_CONSOLIDATED_MONTH_COUNT, state.periodMonthCount);
  }

  function groupName(id) { return state.groups.find(group => group.group_id === id)?.name || id; }
  function categoryById(id) { return state.categories.find(category => category.category_id === id); }
  function sortedEntries() {
    const order = new Map(state.categories.map(category => [category.category_id, category.sort_order]));
    return Domain.overlayCurrentCategoryNames(state.entries, state.categories).sort((a, b) => a.group_name.localeCompare(b.group_name, 'pt-BR') || (order.get(a.category_id) ?? 9999) - (order.get(b.category_id) ?? 9999) || a.category_name.localeCompare(b.category_name, 'pt-BR'));
  }
  function renderKpis(summary) {
    return Domain.CURRENCIES.map(code => {
      const values = summary[code] || { planned: 0, actual: 0, remaining: 0, utilization: null, overspentCount: 0, nearLimitCount: 0, missingActualCount: 0, debts: 0, available: 0, reserves: 0, netPosition: 0 };
      return `<article class="pf-currency-card ${usdClass(code)}"><div class="pf-currency-head"><span>${code === 'BRL' ? 'Real brasileiro' : 'Dólar americano'}</span><b>${code}</b></div><div class="pf-kpi-grid"><div><small>Planejado</small><strong>${money(values.planned, code)}</strong></div><div><small>Gasto no mês</small><strong>${money(values.actual, code)}</strong></div><div class="${values.remaining < 0 ? 'is-negative' : 'is-positive'}"><small>${values.remaining < 0 ? 'Acima do planejado' : 'Restante'}</small><strong>${money(Math.abs(values.remaining), code)}</strong></div><div><small>Uso do planejado</small><strong>${values.utilization == null ? '—' : `${amount(values.utilization)}%`}</strong></div></div><p class="pf-kpi-note">${values.missingActualCount} sem realizado · ${values.nearLimitCount} perto do limite · ${values.overspentCount} acima</p></article>`;
    }).join('');
  }
  function reserveCoverage(code) {
    const reserveBalance = Number(state.reserveSummary?.balances?.[code]) || 0;
    const expenseTotals = state.globalExpenseTotals?.[code] || {};
    const netFutureBalance = Number(expenseTotals.remaining) || 0;
    const cardDebt = Number(expenseTotals.cardDebt) || 0;
    const monthlyDebt = state.monthlyOpenDebts?.[code] || { currentGlobalPlannedRemaining:0, total:0 };
    const futurePlanningBalance = Math.max(0, netFutureBalance - monthlyDebt.currentGlobalPlannedRemaining) + Math.max(0, cardDebt - (monthlyDebt.cardDebt || 0));
    const commitments = Domain.sumGlobalOpenCommitments(expenseTotals, monthlyDebt);
    return { reserveBalance, netFutureBalance, futurePlanningBalance, cardDebt, monthlyDebt, commitments, globalDifference:Domain.reserveMinusOpenExpenses(commitments, reserveBalance) };
  }
  function renderReserveDifferenceCard() {
    return Domain.CURRENCIES.map(code => {
      const difference = reserveCoverage(code).globalDifference;
      const tone = difference > 0 ? 'is-positive' : difference < 0 ? 'is-negative' : 'is-balanced';
      return `<article class="pf-currency-card pf-difference-card pf-difference-card--single" aria-label="Diferença da reserva em ${code} após compromissos"><div class="pf-currency-head"><span>Diferença da reserva</span><b>${code}</b></div><div class="pf-difference-value"><small>Saldo em ${code}</small><strong class="${tone}">${money(difference, code)}</strong></div><p class="pf-kpi-note">Após os compromissos</p></article>`;
    }).join('');
  }
  function renderGlobalReserveSummary() {
    const differenceGuidance = Domain.CURRENCIES.map(code => {
      const difference = reserveCoverage(code).globalDifference;
      if (difference > 0) return `<span class="pf-global-balance-guidance is-positive"><b>${code}</b> Há ${money(difference, code)}</span>`;
      if (difference < 0) return `<span class="pf-global-balance-guidance is-negative"><b>${code}</b> Faltam ${money(Math.abs(difference), code)}</span>`;
      return `<span class="pf-global-balance-guidance is-balanced"><b>${code}</b> Reserva e compromissos estão equilibrados.</span>`;
    }).join('');
    const metrics = [
      { label:'Reserva global (inclui aportes futuros)', value:code => reserveCoverage(code).reserveBalance },
      { label:'Dívidas em aberto do mês atual', value:code => reserveCoverage(code).monthlyDebt.total },
      { label:'Compromissos dos próximos meses', value:code => reserveCoverage(code).futurePlanningBalance },
      { label:'Faturas Nubank (incluídas no total)', value:code => reserveCoverage(code).cardDebt }
    ];
    return `<section class="pf-month-global-summary" aria-label="Resumo global da reserva"><div class="pf-month-global-grid">${metrics.map(metric => `<div class="pf-month-global-metric"><small>${metric.label}</small><div class="pf-month-global-values">${Domain.CURRENCIES.map(code => { const value = metric.value(code); return `<span class="${usdClass(code)} ${metric.tone?.(value) || ''}"><b>${code}</b><strong>${money(value, code)}</strong></span>`; }).join('')}</div></div>`).join('')}</div><p class="pf-month-global-guidance">${differenceGuidance}</p></section>`;
  }
  function renderPeriodKpis(period, { compareReserve = false } = {}) {
    const visibleEntries = state.entries.filter(Domain.hasMonthlyOccurrence);
    const summary = Domain.summarizeByCurrency(visibleEntries);
    return Domain.CURRENCIES.map(code => {
      const values = summary[code] || { planned:0, actual:0, remaining:0, utilization:null };
      const actualMonths = new Set(visibleEntries.filter(entry => entry.currency === code && actualAmountForEntry(entry) != null).map(entry => entry.month_key)).size;
      return `<article class="pf-currency-card ${usdClass(code)}"><div class="pf-currency-head"><span>Despesas de ${esc(period.label)}</span><b>${code}</b></div><div class="pf-kpi-grid"><div><small>${compareReserve ? 'Planejado total' : 'Planejado'}</small><strong>${money(values.planned, code)}</strong></div><div><small>Realizado</small><strong>${money(values.actual, code)}</strong></div><div class="${values.remaining < 0 ? 'is-negative' : 'is-positive'}"><small>${values.remaining < 0 ? 'Acima do planejado' : compareReserve ? 'Restante dos meses' : 'Restante'}</small><strong>${money(Math.abs(values.remaining), code)}</strong></div><div><small>Uso do planejado</small><strong>${values.utilization == null ? '—' : `${amount(values.utilization)}%`}</strong></div></div><p class="pf-kpi-note">Realizado informado em ${actualMonths} de ${period.monthKeys.length} meses · moeda mantida separada</p></article>`;
    }).join('');
  }
  function categoryTable() {
    if (!state.month) return `<div class="pf-empty"><strong>Este mês ainda não foi criado.</strong><span>Crie o mês com o plano do mês anterior ou com os valores padrão das categorias. Os realizados começam em branco.</span><button class="btn primary" type="button" data-action="toggle-create-month">Criar mês</button></div>`;
    if (!state.entries.length) return `<div class="pf-empty"><strong>Este mês ainda não tem categorias.</strong><span>Crie uma categoria para começar. O valor realizado fica vazio até você informar; zero é um valor registrado diferente de “sem lançamento”.</span><button class="btn primary" type="button" data-action="new-category">Nova categoria</button></div>`;
    const rows = sortedEntries().filter(Domain.hasMonthlyOccurrence);
    if (!rows.length) return `<div class="pf-empty"><strong>Nenhuma semana termina em sábado neste mês.</strong><span>As categorias semanais sem ocorrência neste mês não são exibidas nem entram nos totais.</span></div>`;
    const groups = [...new Set(rows.map(row => row.group_name))];
    const rowMarkup = row => {
      const isCard = Domain.isNubankCardCategory(row);
      const now = new Date();
      const actualEditable = Domain.canEditActualForView(row, 'month', now);
      const pace = isCard ? null : Domain.dailyBudgetPace(row, state.monthKey, now);
      const planned = plannedAmountForEntry(row);
      const actual = actualAmountForEntry(row);
      const status = pace?.status || Domain.monthlyCategoryStatus({ ...row, planned_amount:planned, actual_amount:actual }), statusLabel = pace
        ? ({ missing:'Sem realizado', unplanned:'Sem planejamento', under:'Dentro do ritmo', near:'Perto do limite diário', overspent:'Acima do ritmo' })[status]
        : ({ missing:'Sem realizado', unplanned:'Sem planejamento', under:'Dentro do planejado', near:'Perto do limite', overspent:'Acima do planejado' })[status];
      const diff = Domain.monthlyAmountRemaining(planned, actual);
      const paceInfoText = pace ? `Limite ${money(pace.dailyBudget, row.currency)}/dia` : '';
      const paceNote = paceInfoText ? `<button class="pf-budget-info" type="button" title="${esc(paceInfoText)}" aria-label="Informações: ${esc(paceInfoText)}"><span aria-hidden="true">i</span></button>` : '';
      const dueDay = monthlyDueDays.get(normalizeExpenseCategoryName(row.category_name));
      const dueDateNote = dueDay == null ? '' : `<span class="pf-due-date" title="Vencimento mensal: dia ${dueDay}">Vence dia ${dueDay}</span>`;
      const weekPeriod = weeklyCategoryPeriod(row.category_name, [state.monthKey]);
      const category = categoryById(row.category_id);
      const order = state.categories.findIndex(item => item.category_id === row.category_id);
      const plannedField = isCard ? 'card_debt_amount' : 'planned_amount';
      const plannedInputId = isCard ? `card-debt-${row.entry_id}` : `plan-${row.entry_id}`;
      const plannedLabel = isCard ? 'Fatura total do Cartão Nubank' : `Planejado para ${row.category_name}`;
      const plannedPlaceholder = isCard ? 'Não informada' : '—';
      return `<tr class="pf-category-row${isCard ? ' pf-nubank-card-row' : ''} status-${status}"><td class="pf-category-name"><div class="pf-category-heading"><strong>${esc(row.category_name)}</strong>${dueDateNote}${dailyBudgetTarget(pace)}${paceNote}</div>${weekPeriod}${category?.active === false ? '<small>Inativa para novos meses</small>' : ''}</td><td><span class="pf-currency-badge">${row.currency}</span></td><td><label class="pf-visually-hidden" for="${esc(plannedInputId)}">${esc(plannedLabel)}</label><input id="${esc(plannedInputId)}" class="pf-amount-input ${usdClass(row.currency)}" type="text" inputmode="decimal" data-entry-id="${esc(row.entry_id)}" data-entry-field="${plannedField}" value="${planned == null ? '' : amount(planned)}" placeholder="${plannedPlaceholder}" aria-label="${esc(plannedLabel)}" ${Domain.isLunchDinnerCategory(row) && row.planned_amount == null ? `title="Orçamento mensal padrão: ${money(Domain.LUNCH_DINNER_MONTHLY_BUDGET, 'BRL')}"` : ''}></td><td><label class="pf-visually-hidden" for="actual-${esc(row.entry_id)}">Realizado para ${esc(row.category_name)}</label><input id="actual-${esc(row.entry_id)}" class="pf-amount-input ${usdClass(row.currency)}" type="text" inputmode="decimal" data-entry-id="${esc(row.entry_id)}" data-entry-field="actual_amount" value="${actual == null ? '' : amount(actual)}" placeholder="Não lançado" aria-label="Realizado ${esc(row.category_name)}" ${actualEditable ? '' : 'disabled title="Realizado editável nos meses anteriores, no atual e no mês seguinte, somente na aba Mensal."'}></td><td class="${diff == null ? 'muted' : diff < 0 ? 'negative' : 'positive'}">${diff == null ? '—' : money(diff, row.currency)}</td><td><span class="pf-status ${status}">${statusLabel}</span></td><td><div class="pf-row-actions">${category ? `<button class="pf-icon-button" type="button" title="Editar categoria" aria-label="Editar ${esc(category.name)}" data-action="edit-category" data-id="${esc(category.category_id)}">Editar</button>` : ''}<button class="pf-icon-button" type="button" title="Subir categoria" aria-label="Subir ${esc(row.category_name)}" data-action="move-category" data-id="${esc(row.category_id)}" data-direction="-1" ${order <= 0 ? 'disabled' : ''}>↑</button><button class="pf-icon-button" type="button" title="Descer categoria" aria-label="Descer ${esc(row.category_name)}" data-action="move-category" data-id="${esc(row.category_id)}" data-direction="1" ${order < 0 || order >= state.categories.length - 1 ? 'disabled' : ''}>↓</button></div></td></tr>`;
    };
    const monthlyTotals = Domain.CURRENCIES.map(code => {
      const currencyRows = rows.filter(row => row.currency === code);
      const plannedAmounts = currencyRows.map(plannedAmountForEntry).filter(value => value != null);
      const actualAmounts = currencyRows.map(actualAmountForEntry).filter(value => value != null);
      const remainingAmounts = currencyRows.map(row => Domain.monthlyAmountRemaining(plannedAmountForEntry(row), actualAmountForEntry(row))).filter(value => value != null);
      if (!plannedAmounts.length && !actualAmounts.length) return '';
      const sum = values => Math.round((values.reduce((total, value) => total + value, 0) + Number.EPSILON) * 100) / 100;
      const planned = sum(plannedAmounts), actual = sum(actualAmounts), remaining = sum(remainingAmounts);
      return `<tr class="pf-category-total-row ${usdClass(code)}"><th scope="row">Total</th><td><span class="pf-currency-badge">${code}</span></td><td>${plannedAmounts.length ? money(planned, code) : '—'}</td><td>${actualAmounts.length ? money(actual, code) : '—'}</td><td class="${remaining < 0 ? 'negative' : 'positive'}">${remainingAmounts.length ? money(remaining, code) : '—'}</td><td class="muted">—</td><td class="muted">—</td></tr>`;
    }).join('');
    return `<div class="pf-table-scroll"><table class="pf-table pf-month-table"><thead><tr><th>Categoria</th><th>Moeda</th><th>Planejado</th><th>Realizado</th><th>Saldo do planejado</th><th>Situação</th><th>Ação</th></tr></thead><tbody>${groups.map(group => `<tr class="pf-group-row"><th colspan="7">${esc(group)}</th></tr>${rows.filter(row => row.group_name === group).map(rowMarkup).join('')}`).join('')}</tbody><tfoot class="pf-month-totals">${monthlyTotals}</tfoot></table></div>`;
  }
  function periodCategoryTable(period, { consolidated = false } = {}) {
    if (!state.entries.length) return `<div class="pf-empty"><strong>Sem despesas cadastradas para ${esc(period.label)}.</strong><span>Esta visão mostra os meses separadamente, sem criar ou alterar lançamentos automaticamente.</span></div>`;
    const currentMonthKey = localMonth(new Date());
    const periodEntries = Domain.overlayCurrentCategoryNames(state.entries, state.categories).filter(Domain.hasMonthlyOccurrence);
    const entriesForTotals = periodEntries;
    const entryByMonthCategory = new Map(periodEntries.map(entry => [`${entry.month_key}::${entry.category_id}`, entry]));
    const entryByMonthCategoryCurrency = new Map(periodEntries.map(entry => [`${entry.month_key}::${entry.category_id}::${entry.currency}`, entry]));
    const order = new Map(state.categories.map(category => [category.category_id, category.sort_order]));
    const sortRows = values => values.sort((a, b) => a.group_name.localeCompare(b.group_name, 'pt-BR') || (order.get(a.category_id) ?? 9999) - (order.get(b.category_id) ?? 9999) || a.category_name.localeCompare(b.category_name, 'pt-BR'));
    const currencyRows = sortRows(Domain.summarizePeriodEntries(entriesForTotals, period.monthKeys));
    if (!currencyRows.length) return `<div class="pf-empty"><strong>Nenhuma semana termina em sábado neste período.</strong><span>As categorias semanais sem ocorrência nos meses selecionados não entram nos totais.</span></div>`;
    Domain.applyLunchDinnerBudgetFallback(currencyRows, periodEntries, period.monthKeys);
    const monthlyTotals = consolidated ? Domain.summarizeMonthlyPeriodTotals(currencyRows, period.monthKeys) : null;
    const monthlyOpenTotals = consolidated ? new Map(period.monthKeys.map(monthKey => [monthKey, Object.fromEntries(Domain.CURRENCIES.map(code => [code, null]))])) : null;
    if (consolidated) {
      for (const row of currencyRows) {
        for (const monthKey of period.monthKeys) {
          const values = row.months?.[monthKey];
          if (values?.planned == null) continue;
          const totals = monthlyOpenTotals.get(monthKey);
          const remaining = Math.max(0, values.planned - (values.actual ?? 0));
          totals[row.currency] = (totals[row.currency] ?? 0) + remaining;
        }
      }
    }
    const rows = consolidated ? (() => {
      const byCategory = new Map();
      const sumNullable = (current, value) => value == null ? current : (current ?? 0) + value;
      for (const source of currencyRows) {
        const key = `${source.group_id}::${source.category_id}`;
        let row = byCategory.get(key);
        if (!row) {
          row = {
            ...source,
            currencyRows:true,
            currencies:[],
            currencyByMonth:{},
            plannedByCurrency:{},
            actualByCurrency:{},
            months:Object.fromEntries(period.monthKeys.map(monthKey => [monthKey, {}])),
          };
          byCategory.set(key, row);
        }
        if (!row.currencies.includes(source.currency)) row.currencies.push(source.currency);
        row.plannedByCurrency[source.currency] = sumNullable(row.plannedByCurrency[source.currency], source.planned_amount);
        row.actualByCurrency[source.currency] = sumNullable(row.actualByCurrency[source.currency], source.actual_amount);
        for (const monthKey of period.monthKeys) {
          const entry = entryByMonthCategory.get(`${monthKey}::${source.category_id}`);
          if (entry?.currency !== source.currency) continue;
          row.currencyByMonth[monthKey] = source.currency;
          row.months[monthKey][source.currency] = source.months[monthKey];
        }
      }
      return sortRows([...byCategory.values()].map(row => {
        row.currencies.sort((a, b) => Domain.CURRENCIES.indexOf(a) - Domain.CURRENCIES.indexOf(b));
        row.currency = row.currencies[0] || row.currency;
        row.planned_amount = row.plannedByCurrency[row.currency] ?? null;
        row.actual_amount = row.actualByCurrency[row.currency] ?? null;
        return row;
      }));
    })() : currencyRows;
    const groups = [...new Set(rows.map(row => row.group_name))];
    const monthlyTotalsCell = monthKey => Domain.CURRENCIES.map(code => {
      const values = monthlyTotals?.[monthKey]?.[code];
      if (!values?.categoryCount) return '';
      const plannedOpen = monthlyOpenTotals?.get(monthKey)?.[code] ?? null;
      const hasTotals = plannedOpen != null || values.actual != null;
      return `<div class="pf-month-total-currency ${usdClass(code)}"><strong>${code}</strong><span title="Despesas previstas em aberto"><b>${plannedOpen == null ? '—' : money(plannedOpen, code)}</b></span><span title="Gasto no mês"><b>${values.actual == null ? '—' : money(values.actual, code)}</b></span>${hasTotals ? '' : '<small class="pf-month-total-empty">Sem valores lançados</small>'}</div>`;
    }).filter(Boolean).join('') || '<span class="muted">—</span>';
    const monthlyTotalsFooter = consolidated
      ? `<tfoot class="pf-month-totals"><tr><th scope="row"><div class="pf-month-total-labels"><span>Despesas previstas em aberto</span><span>Gasto no mês</span></div></th>${period.monthKeys.map((monthKey) => `<td class="pf-quarter-month ${monthKey === currentMonthKey ? 'pf-quarter-current-month' : ''} ${monthKey === '2027-05' ? 'pf-period-end-divider' : ''}" data-month="${monthKey}">${monthlyTotalsCell(monthKey)}</td>`).join('')}</tr></tfoot>`
      : '';
    const rowMarkup = row => {
      const isNubankCard = isNubankCardCategory(row);
      const statusText = status => ({ missing:'Sem realizado', unplanned:'Sem planejamento', under:'Dentro do planejado', near:'Perto do limite', overspent:'Acima do planejado' })[status];
      const categoryStatuses = row.currencyRows
        ? row.currencies.map(currency => ({ currency, status:Domain.monthlyCategoryStatus({ planned_amount:row.plannedByCurrency[currency], actual_amount:row.actualByCurrency[currency] }) }))
        : [{ currency:row.currency, status:Domain.monthlyCategoryStatus(row) }];
      const statusPriority = { missing:0, unplanned:1, under:2, near:3, overspent:4 };
      const status = categoryStatuses.reduce((worst, item) => statusPriority[item.status] > statusPriority[worst] ? item.status : worst, 'missing');
      const statusMarkup = row.currencyRows
        ? categoryStatuses.map(item => `<span class="pf-status ${item.status}">${row.currencies.length > 1 ? `${item.currency}: ` : ''}${statusText(item.status)}</span>`).join(' ')
        : `<span class="pf-status ${status}">${statusText(status)}</span>`;
      const valuesForMonth = monthKey => row.currencyRows
        ? row.months[monthKey]?.[row.currencyByMonth[monthKey] || row.currency] || { planned:null, actual:null }
        : row.months[monthKey];
      const currencyForMonth = monthKey => row.currencyRows ? row.currencyByMonth[monthKey] || row.currency : row.currency;
      const currentMonthValues = valuesForMonth(currentMonthKey);
      const currentCurrency = currencyForMonth(currentMonthKey);
      const currentPace = !isNubankCard && period.monthKeys.includes(currentMonthKey) && currentMonthValues
        ? Domain.dailyBudgetPace({ ...row, currency:currentCurrency, planned_amount:currentMonthValues.planned, actual_amount:currentMonthValues.actual }, currentMonthKey, new Date())
        : null;
      const currentPaceLabel = currentPace ? ({ missing:'Sem realizado', under:'No ritmo', near:'Perto do limite diário', overspent:'Acima do ritmo', unplanned:'Sem planejamento' })[currentPace.status] : '';
      const hideProductPaceNote = normalizeExpenseCategoryName(row.category_name).replace(/\s+/g, ' ') === 'almoco/janta cartao nub';
      const productPaceNote = !consolidated && currentPace && !hideProductPaceNote ? `<small class="pf-quarter-pace-note ${currentPace.status}">${currentPaceLabel}${currentPace.actualDailyAverage == null ? ` · limite ${money(currentPace.dailyBudget, currentCurrency)}/dia` : ` · média ${money(currentPace.actualDailyAverage, currentCurrency)}/dia vs. ${money(currentPace.dailyBudget, currentCurrency)}/dia`}</small>` : '';
      const weekPeriod = consolidated ? '' : weeklyCategoryPeriod(row.category_name, period.monthKeys);
      const monthCells = period.monthKeys.map((monthKey, monthIndex) => {
        const values = valuesForMonth(monthKey);
        const monthCurrency = currencyForMonth(monthKey);
        const monthEntry = consolidated
          ? entryByMonthCategory.get(`${monthKey}::${row.category_id}`)
          : entryByMonthCategoryCurrency.get(`${monthKey}::${row.category_id}::${row.currency}`);
        const monthActual = actualAmountForEntry(monthEntry);
        const isCurrentMonth = monthKey === currentMonthKey;
        const isFutureMonth = monthKey > currentMonthKey;
        const actualEditable = Boolean(monthEntry && Domain.canEditActualForEntry(monthEntry, now));
        const isFutureWeekOneBeforeStart = isFutureMonth && /\bsemana\s*1\b/i.test(row.category_name) && !actualEditable;
        const periodQuickPayButton = !consolidated && monthEntry && values.planned != null && !isFutureWeekOneBeforeStart
          ? quickPayButtonMarkup(monthEntry, values.planned, true)
          : '';
        const planPayButton = isFutureMonth && !actualEditable && monthEntry?.actual_amount == null ? periodQuickPayButton : '';
        const actualMarkup = isFutureMonth && !actualEditable && monthEntry?.actual_amount == null ? '' : actualEditable && !consolidated
          ? `<span><small>Real.</small><label class="pf-visually-hidden" for="actual-${esc(monthEntry.entry_id)}">Realizado ${esc(row.category_name)} em ${quarterMonthLabel(monthKey)}</label><input id="actual-${esc(monthEntry.entry_id)}" class="pf-amount-input ${usdClass(monthCurrency)}" type="text" inputmode="decimal" data-entry-id="${esc(monthEntry.entry_id)}" data-entry-field="actual_amount" value="${monthActual == null ? '' : amount(monthActual)}" placeholder="Adicionar" aria-label="Realizado ${esc(row.category_name)} em ${quarterMonthLabel(monthKey)}">${periodQuickPayButton}</span>`
          : `<span><small>Real.</small><b class="${usdClass(monthCurrency)}">${monthActual == null ? '—' : money(monthActual, monthCurrency)}</b>${periodQuickPayButton}</span>`;
        const plannedMarkup = `<span><small>Plan.</small><b class="${usdClass(monthCurrency)}">${values.planned == null ? '—' : money(values.planned, monthCurrency)}</b>${planPayButton}</span>`;
        const cellContent = consolidated && isCurrentMonth
          ? `<div class="pf-consolidated-current-values">${plannedMarkup}${actualMarkup}</div>`
          : `${plannedMarkup}${actualMarkup}`;
        return `<td class="pf-quarter-month ${isCurrentMonth ? 'pf-quarter-current-month' : ''} ${consolidated && monthKey === '2027-05' ? 'pf-period-end-divider' : ''}" data-month="${monthKey}">${cellContent}</td>`;
      }).join('');
      const periodTotalLabel = consolidated ? 'período' : 'tri.';
      const totalMarkup = row.currencyRows
        ? row.currencies.map(currency => `<span><small>Plan. ${periodTotalLabel}${row.currencies.length > 1 ? ` · ${currency}` : ''}</small><b class="${usdClass(currency)}">${row.plannedByCurrency[currency] == null ? '—' : money(row.plannedByCurrency[currency], currency)}</b></span><span><small>Real. ${periodTotalLabel}${row.currencies.length > 1 ? ` · ${currency}` : ''}</small><b class="${usdClass(currency)}">${row.actualByCurrency[currency] == null ? '—' : money(row.actualByCurrency[currency], currency)}</b></span>`).join('')
        : `<span><small>Plan. ${periodTotalLabel}</small><b class="${usdClass(row.currency)}">${row.planned_amount == null ? '—' : money(row.planned_amount, row.currency)}</b></span><span><small>Real. ${periodTotalLabel}</small><b class="${usdClass(row.currency)}">${row.actual_amount == null ? '—' : money(row.actual_amount, row.currency)}</b></span>`;
      const diffMarkup = row.currencyRows
        ? row.currencies.map(currency => {
          const planned = row.plannedByCurrency[currency], actual = row.actualByCurrency[currency];
          const diff = planned == null || actual == null ? null : planned - actual;
          return `<span class="pf-mixed-currency-diff ${diff == null ? 'muted' : diff < 0 ? 'negative' : 'positive'}"><small>${row.currencies.length > 1 ? `${currency} ` : ''}</small>${diff == null ? '—' : money(diff, currency)}</span>`;
        }).join('')
        : row.planned_amount == null || row.actual_amount == null ? '—' : money(row.planned_amount - row.actual_amount, row.currency);
      const currencyLabel = row.currencyRows ? row.currencies.join(' / ') : row.currency;
      const currencyCell = consolidated ? '' : `<td><span class="pf-currency-badge">${currencyLabel}</span></td>`;
      const paceTarget = consolidated && Domain.isLunchDinnerCategory(row) ? '' : dailyBudgetTarget(currentPace);
      return `<tr class="pf-category-row status-${status}${isNubankCard ? ' pf-nubank-card-row' : ''}"><td class="pf-category-name"><strong>${esc(row.category_name)}</strong>${weekPeriod}${paceTarget}${productPaceNote}</td>${currencyCell}${monthCells}${consolidated ? '' : `<td class="pf-quarter-total">${totalMarkup}</td><td class="pf-quarter-remaining">${diffMarkup}</td><td class="pf-status-list">${statusMarkup}</td>`}</tr>`;
    };
    const totalTitle = consolidated ? 'Total do consolidado' : 'Total do trimestre';
    const groupColumnCount = period.monthKeys.length + (consolidated ? 1 : 5);
    const groupRows = groups.map(group => {
      const headingCells = consolidated
        ? `<th scope="row">${esc(group)}</th>${period.monthKeys.map((monthKey) => `<td class="pf-quarter-month ${monthKey === '2027-05' ? 'pf-period-end-divider' : ''}" data-month="${monthKey}" aria-hidden="true"></td>`).join('')}`
        : `<th colspan="${groupColumnCount}">${esc(group)}</th>`;
      return `<tr class="pf-group-row">${headingCells}</tr>${rows.filter(row => row.group_name === group).map(rowMarkup).join('')}`;
    }).join('');
    const currencyHeader = consolidated ? '' : '<th>Moeda</th>';
    return `<div class="pf-table-scroll"><table class="pf-table pf-quarter-table ${consolidated ? 'pf-consolidated-table' : ''}"><thead><tr><th>Categoria</th>${currencyHeader}${period.monthKeys.map((monthKey) => `<th class="${monthKey === currentMonthKey ? 'pf-quarter-current-month' : ''} ${consolidated && monthKey === '2027-05' ? 'pf-period-end-divider' : ''}">${quarterMonthLabel(monthKey)}<small class="pf-quarter-month-count">${monthKey > currentMonthKey ? (Domain.canEditActualForEntry({ month_key:monthKey, category_name:'semana 1' }, now) ? 'Semana 1 liberada' : 'Só planejado') : 'Planejado · realizado'}</small></th>`).join('')}${consolidated ? '' : `<th>${totalTitle}</th><th>Saldo do planejado</th><th>Situação</th>`}</tr></thead><tbody>${groupRows}</tbody>${monthlyTotalsFooter}</table></div>`;
  }
  function managementMarkup() {
    const reserveRows = state.funds.filter(item => item.type === 'reserve');
    const availableRows = state.funds.filter(item => item.type === 'available');
    const reserveBalance = Domain.CURRENCIES.map(code => {
      const summary = state.reserveSummary;
      return `<div class="pf-reserve-balance"><b>${code}</b><span>Reserva acumulada ${money(summary?.balances?.[code] || 0, code)}</span><small>Aportes brutos ${money(summary?.contributed?.[code] || 0, code)} · juros ${money(summary?.interests?.[code] || 0, code)} · resgates ${money(summary?.withdrawals?.[code] || 0, code)} · impostos ${money(summary?.taxes?.[code] || 0, code)}</small><small>Gastos realizados ${money(summary?.spent?.[code] || 0, code)}</small></div>`;
    }).join('');
    const categoryGroups = state.groups.length
      ? state.groups.map(group => `<div class="pf-catalog-row"><div><strong>${esc(group.name)}</strong><small>${state.categories.filter(category => category.group_id === group.group_id).length} categoria(s) vinculada(s)${group.active ? '' : ' · inativo'}</small></div><div class="pf-actions"><button class="pf-icon-button" type="button" data-action="edit-group" data-id="${esc(group.group_id)}">Editar</button><button class="pf-icon-button" type="button" data-action="toggle-group" data-id="${esc(group.group_id)}">${group.active ? 'Inativar' : 'Ativar'}</button></div></div>`).join('')
      : '<p class="pf-empty-inline">Nenhum grupo cadastrado.</p>';
    const categories = state.categories.map((category, index) => `<div class="pf-catalog-row pf-category-catalog"><div><strong>${esc(category.name)}</strong></div><div class="pf-actions"><button class="pf-icon-button" type="button" data-action="edit-category" data-id="${esc(category.category_id)}">Editar</button><button class="pf-icon-button" type="button" data-action="toggle-category" data-id="${esc(category.category_id)}">${category.active ? 'Inativar' : 'Ativar'}</button>${index > 0 ? `<button class="pf-icon-button" type="button" aria-label="Subir ${esc(category.name)}" data-action="move-category" data-id="${esc(category.category_id)}" data-direction="-1">↑</button>` : ''}${index < state.categories.length - 1 ? `<button class="pf-icon-button" type="button" aria-label="Descer ${esc(category.name)}" data-action="move-category" data-id="${esc(category.category_id)}" data-direction="1">↓</button>` : ''}</div></div>`).join('');
    const categoryPanel = `<section class="card panel pf-subpanel"><div class="panel-head"><div><h2>Categorias e grupos</h2><p>Os padrões valem para novos meses; alterar o cadastro não reescreve meses anteriores.</p></div><div class="pf-actions"><button class="btn hub-standard-action" type="button" data-action="new-group">Novo grupo</button><button class="btn primary" type="button" data-action="new-category">Nova categoria</button></div></div><div class="pf-catalog-list">${categoryGroups}${categories}</div></section>`;
    const reservePanel = `<section class="card panel pf-subpanel"><div class="panel-head"><div><h2>Disponibilidade e reserva global</h2></div><div class="pf-actions"><button class="btn hub-standard-action" type="button" data-action="new-fund" ${state.month ? '' : 'disabled'}>Adicionar disponível</button><button class="btn primary" type="button" data-action="new-reserve" ${state.month ? '' : 'disabled'}>Adicionar à reserva</button></div></div><div class="pf-reserve-balances">${reserveBalance}</div>${availableRows.length ? positionList(availableRows, 'fund') : ''}<h3 class="pf-position-heading">Aportes da reserva global</h3>${positionList(reserveRows, 'reserve')}</section>`;
    const debtPanel = `<section class="card panel pf-subpanel"><div class="panel-head"><div><h2>Dívidas do mês</h2><p>Fotografia mensal independente por moeda; marcar uma dívida como paga preserva os meses anteriores.</p></div><button class="btn primary" type="button" data-action="new-debt" ${state.month ? '' : 'disabled'}>Adicionar dívida</button></div>${positionList(state.debts, 'debt')}</section>`;
    return `<div class="pf-management-grid">${categoryPanel}<div class="pf-management-stack">${reservePanel}${debtPanel}</div></div>`;
  }
  function positionList(items, kind) {
    const isReserve = kind === 'reserve';
    if (!items.length) return `<p class="pf-empty-inline">${isReserve ? 'Nenhum aporte da reserva até este mês.' : 'Nenhum registro neste mês.'}</p>`;
    const editAction = isReserve ? 'edit-reserve' : `edit-${kind}`;
    const deleteAction = isReserve ? 'delete-reserve' : `delete-${kind}`;
    const deleteId = isReserve ? item => item.item_id : item => item.snapshot_id;
    return `<div class="pf-position-list${isReserve ? ' pf-reserve-list' : ''}">${items.map(item => `<div class="pf-position-row"><div><strong>${esc(item.name)}</strong>${isReserve ? '' : `<small>${kind === 'debt' ? item.status === 'paid' ? 'Paga' : 'Em aberto' : 'Disponível'} · ${item.currency}${item.notes ? ` · ${esc(item.notes)}` : ''}</small>`}</div><b>${money(item.amount, item.currency)}</b><div class="pf-actions"><button class="pf-icon-button" type="button" data-action="${editAction}" data-id="${esc(item.item_id)}">Editar</button><button class="pf-icon-button danger" type="button" data-action="${deleteAction}" data-id="${esc(deleteId(item))}">${isReserve ? 'Remover aporte global' : 'Remover deste mês'}</button></div></div>`).join('')}</div>`;
  }
  function modalMarkup() {
    return state.modal ? `<div class="pf-modal-backdrop" data-action="close-modal"><section class="pf-modal${state.modal.type === 'reserve' ? ' pf-reserve-modal' : ''}" role="dialog" aria-modal="true" aria-labelledby="pfModalTitle"><div class="pf-modal-head"><h2 id="pfModalTitle">${esc(state.modal.title)}</h2><button class="pf-icon-button" type="button" aria-label="Fechar" data-action="close-modal">×</button></div><form data-form="${esc(state.modal.type)}" data-id="${esc(state.modal.id || '')}">${state.modal.body}${state.modal.type === 'reserve' ? '' : '<div class="pf-actions pf-modal-actions"><button class="btn" type="button" data-action="close-modal">Cancelar</button><button class="btn primary" type="submit">Salvar</button></div>'}</form></section></div>` : '';
  }
  function render() {
    renderedDailyPaceDay = localDayKey(new Date());
    const isMonth = state.viewMode === 'month';
    const isQuarter = state.viewMode === 'quarter';
    const isConsolidated = state.viewMode === 'consolidated';
    const isPeriodView = isQuarter || isConsolidated;
    const period = isQuarter ? Domain.quarterPeriod(state.monthKey) : isConsolidated ? Domain.consolidatedPeriod(state.monthKey, state.periodMonthCount) : null;
    const financeEntries = isMonth ? state.entries.filter(Domain.hasMonthlyOccurrence) : state.entries;
    const summary = Domain.summarizeByCurrency(financeEntries, state.debts, state.funds, Domain.DEFAULT_SETTINGS, isMonth ? state.reserveSummary?.balances : null);
    const periodLabel = isPeriodView ? period.label : monthName(state.monthKey);
    const hasMonth = !!state.month;
    const now = new Date();
    const actualMonthEditable = Domain.canEditActualForView({ month_key:state.monthKey }, 'month', now);
    const viewingPastMonth = state.monthKey < localMonth(now);
    const fiscalWeekOpen = isMonth && !actualMonthEditable && state.entries.some(entry => Domain.canEditActualForEntry(entry, now));
    const helpText = isPeriodView
      ? ''
      : hasMonth
        ? viewingPastMonth ? 'Mês anterior: o Realizado pode ser corrigido. Meses históricos continuam fora da diferença da reserva atual.' : actualMonthEditable ? 'Na aba Mensal, edite o Realizado nos meses anteriores, no atual e no mês seguinte. Zero é diferente de vazio.' : fiscalWeekOpen ? 'A semana fiscal 1 deste mês já está aberta: o realizado pode ser lançado desde o domingo que inicia o período.' : 'Na aba Mensal, o Realizado fica bloqueado a partir do segundo mês futuro.'
        : `O mês ${esc(monthName(state.monthKey))} não foi criado.`;
    const mainTable = isPeriodView ? periodCategoryTable(period, { consolidated:isConsolidated }) : categoryTable();
    const monthlyActions = isMonth && hasMonth
      ? '<button class="btn hub-standard-action" type="button" data-action="toggle-create-month">Criar outro mês</button><button class="btn primary hub-standard-action" type="button" data-action="new-category">Nova categoria</button>'
      : isMonth && !hasMonth ? '<button class="btn primary hub-standard-action" type="button" data-action="new-category" disabled>Nova categoria</button>' : '';
    const viewToggle = `<div class="pf-view-toggle" role="group" aria-label="Visão do Controle de gastos"><button class="${isMonth ? 'active' : ''}" type="button" data-action="set-view" data-view="month" aria-pressed="${isMonth}">Mensal</button><button class="${isConsolidated ? 'active' : ''}" type="button" data-action="set-view" data-view="consolidated" aria-pressed="${isConsolidated}">Consolidado</button></div>`;
    const periodNavigationLabel = isQuarter ? 'trimestre' : isConsolidated ? 'mês inicial do consolidado' : 'mês';
    const currentPeriodLabel = isQuarter ? 'Trimestre atual' : isConsolidated ? 'Começar no mês atual' : 'Mês atual';
    const periodShiftLabel = isQuarter ? 'Trimestre' : isConsolidated ? 'Mês inicial' : 'Mês';
    const monthCountLimit = consolidatedMonthLimit();
    const monthCountControl = isConsolidated ? `<label class="pf-period-length" title="O consolidado exibe no mínimo 8 meses; o limite acompanha os meses cadastrados.">Meses <input type="number" min="${Domain.MIN_CONSOLIDATED_MONTH_COUNT}" max="${monthCountLimit}" step="1" inputmode="numeric" data-action="set-period-length" aria-label="Quantidade de meses no consolidado" value="${state.periodMonthCount}"></label>` : '';
    const monthNavigation = `<div class="pf-month-nav" role="group" aria-label="Navegação por ${periodNavigationLabel}"><div class="hub-month-navigation${isPeriodView ? ' hub-month-navigation--period' : ''}"><button class="btn hub-month-arrow" type="button" data-action="period-shift" data-delta="-1" aria-label="${periodShiftLabel} anterior">‹</button><span class="hub-month-label" aria-live="polite">${esc(periodLabel)}</span><button class="btn hub-month-arrow" type="button" data-action="period-shift" data-delta="1" aria-label="Próximo ${periodShiftLabel.toLowerCase()}">›</button></div><button class="btn hub-month-current hub-standard-action" type="button" data-action="current-period">${currentPeriodLabel}</button></div>`;
    const panelActions = `<div class="pf-main-controls">${monthCountControl}${monthNavigation}${monthlyActions}</div>`;
    root.innerHTML = `<section class="pf-shell"><header class="pf-page-head pf-page-head-actions-only"><div class="pf-header-actions">${viewToggle}</div></header><section class="pf-kpis" aria-label="Resumo por moeda e diferença">${isPeriodView ? renderPeriodKpis(period, { compareReserve:isConsolidated }) : renderKpis(summary)}${renderReserveDifferenceCard()}</section><section class="card panel pf-main-panel"><div class="panel-head"><div><h2>${isPeriodView ? `Despesas por ${esc(period.label)}` : 'Planejado × realizado'}</h2>${helpText ? `<p>${helpText}</p>` : ''}</div>${panelActions}</div>${isMonth ? `<div class="pf-create-month ${state.createMonthOpen ? '' : 'hidden'}"><label for="pfPlanSource">Plano para ${esc(monthName(state.monthKey))}</label><select id="pfPlanSource" class="search"><option value="previous">Copiar somente o planejado do mês anterior</option><option value="defaults">Usar os valores padrão das categorias</option></select><span>Realizados ficam em branco. Dívidas em aberto, disponibilidade e reservas são trazidas como ponto de partida mensal, sem alterar o mês anterior.</span><button class="btn primary" type="button" data-action="create-month">Criar mês</button><button class="btn" type="button" data-action="toggle-create-month">Cancelar</button></div>` : ''}${mainTable}</section>${isPeriodView ? '' : managementMarkup()}${modalMarkup()}<p class="pf-footnote">Dados armazenados localmente neste navegador. Valores de BRL e USD são calculados em separado; a moeda do lançamento mensal preserva a fonte.</p></section>`;
    root.innerHTML = root.innerHTML.replace('Realizados ficam em branco. Dívidas em aberto, disponibilidade e reservas são trazidas como ponto de partida mensal, sem alterar o mês anterior.', 'Realizados ficam em branco. Dívidas em aberto e saldos disponíveis são trazidos; a reserva global permanece igual à soma dos aportes, e os gastos são acompanhados nas despesas.');
    const createMonthNote = root.querySelector('.pf-create-month span');
    if (createMonthNote) createMonthNote.textContent = 'Realizados ficam em branco. Dívidas e saldos são trazidos; a reserva global considera aportes menos resgates e impostos registrados, sem abatimento automático de gastos.';
    root.querySelector('.pf-kpis')?.insertAdjacentHTML('afterend', renderGlobalReserveSummary());
    const periodLengthField = root.querySelector('.pf-period-length');
    if (periodLengthField) periodLengthField.insertAdjacentHTML('afterend', `<span class="pf-period-adjust"><button class="pf-period-adjust-button" type="button" data-action="adjust-period-length" data-delta="1" aria-label="Aumentar em um mês" title="Adicionar um mês" ${state.periodMonthCount >= monthCountLimit ? 'disabled' : ''}>↑</button><button class="pf-period-adjust-button" type="button" data-action="adjust-period-length" data-delta="-1" aria-label="Diminuir em um mês" title="Remover um mês" ${state.periodMonthCount <= Domain.MIN_CONSOLIDATED_MONTH_COUNT ? 'disabled' : ''}>↓</button></span>`);
  }

  async function refreshDailyPaceForToday() {
    const today = localDayKey(new Date());
    if (today === renderedDailyPaceDay) return true;
    if (document.visibilityState === 'hidden' || state.busy || state.modal || root.querySelector('input:focus,select:focus,textarea:focus')) return false;
    try {
      await loadMonth();
      return true;
    } catch (error) {
      toast(error.message || 'Não foi possível atualizar as metas diárias.', true);
      return false;
    }
  }
  function scheduleDailyPaceRefresh(delay = null) {
    if (dailyPaceRefreshTimer != null) clearTimeout(dailyPaceRefreshTimer);
    const now = new Date();
    const nextCheck = delay ?? Domain.millisecondsUntilNextLocalMidnight(now) + 50;
    dailyPaceRefreshTimer = setTimeout(async () => {
      dailyPaceRefreshTimer = null;
      if (document.visibilityState !== 'hidden' && !(await refreshDailyPaceForToday())) {
        scheduleDailyPaceRefresh(30_000);
        return;
      }
      scheduleDailyPaceRefresh();
    }, Math.max(1, nextCheck));
  }
  async function handleDailyPaceResume() {
    if (document.visibilityState === 'hidden') return;
    if (!(await refreshDailyPaceForToday())) {
      scheduleDailyPaceRefresh(30_000);
      return;
    }
    scheduleDailyPaceRefresh();
  }
  document.addEventListener('visibilitychange', handleDailyPaceResume);
  window.addEventListener('focus', handleDailyPaceResume);

  function openModal(type, id = '') {
    if (type === 'category' && !id && !state.groups.some(group => group.active)) { toast('Cadastre um grupo ativo antes de criar categorias.', true); return; }
    state.modal = { type, id, title: '', body: '' };
    if (type === 'category') {
      const item = id ? categoryById(id) : null;
      state.modal.title = item ? 'Editar categoria' : 'Nova categoria';
      const selectableGroups = state.groups.filter(group => group.active || group.group_id === item?.group_id);
      state.modal.body = `<label>Nome<input name="name" required maxlength="80" value="${esc(item?.name || '')}"></label><label>Grupo<select name="group_id" required>${selectableGroups.map(group => `<option value="${esc(group.group_id)}" ${group.group_id === (item?.group_id || selectableGroups[0]?.group_id) ? 'selected' : ''}>${esc(group.name)}${group.active ? '' : ' (inativo)'}</option>`).join('')}</select></label><div class="pf-form-row"><label>Moeda<select name="currency"><option value="BRL" ${item?.currency !== 'USD' ? 'selected' : ''}>BRL · Real</option><option value="USD" ${item?.currency === 'USD' ? 'selected' : ''}>USD · Dólar</option></select></label><label>Planejado padrão<input name="default_plan" inputmode="decimal" placeholder="Opcional" value="${item?.default_plan == null ? '' : amount(item.default_plan)}"></label></div>`;
    } else if (type === 'group') {
      const item = id ? state.groups.find(group => group.group_id === id) : null;
      state.modal.title = item ? 'Renomear grupo' : 'Novo grupo';
      state.modal.body = `<label>Nome do grupo<input name="name" required maxlength="80" value="${esc(item?.name || '')}"></label>${item ? `<label>Situação<select name="active"><option value="true" ${item.active ? 'selected' : ''}>Ativo</option><option value="false" ${item.active ? '' : 'selected'}>Inativo</option></select></label>` : ''}`;
    } else if (type === 'debt' || type === 'fund' || type === 'reserve') {
      const collection = type === 'debt' ? state.debts : type === 'reserve' ? state.funds.filter(value => value.type === 'reserve') : state.funds.filter(value => value.type === 'available');
      const item = id ? collection.find(value => value.item_id === id) : null;
      const isNubankReserve = Domain.isNubankReserve(item);
      state.modal.title = type === 'debt'
        ? item ? 'Editar dívida do mês' : 'Adicionar dívida'
        : type === 'reserve' ? item ? 'Editar aporte da reserva global' : 'Adicionar à reserva global'
          : item ? 'Editar saldo disponível do mês' : 'Adicionar saldo disponível';
      const reserveOperations = type === 'reserve' && item ? reserveOperationsMarkup(item) : '';
      const currencyLocked = type === 'reserve' && item?.reserve_movements?.length;
      const reserveRowClass = type === 'reserve' ? 'pf-form-row pf-reserve-form-row' : 'pf-form-row';
      const reserveInlineActions = type === 'reserve' ? '<div class="pf-actions pf-reserve-inline-actions"><button class="btn" type="button" data-action="close-modal">Cancelar</button><button class="btn primary" type="submit">Salvar</button></div>' : '';
      state.modal.body = `<label>Nome<input name="name" required maxlength="100" value="${esc(item?.name || '')}"></label><div class="${reserveRowClass}"><label>Valor<input name="amount" inputmode="decimal" required value="${item ? amount(item.amount) : ''}"></label><label>Moeda<select name="currency" ${currencyLocked ? 'disabled title="A moeda não pode ser alterada depois de registrar movimentações."' : ''}><option value="BRL" ${item?.currency !== 'USD' ? 'selected' : ''}>BRL · Real</option><option value="USD" ${item?.currency === 'USD' ? 'selected' : ''}>USD · Dólar</option></select></label>${reserveInlineActions}</div>${type === 'debt' ? `<label>Situação<select name="status"><option value="open" ${item?.status !== 'paid' ? 'selected' : ''}>Em aberto</option><option value="paid" ${item?.status === 'paid' ? 'selected' : ''}>Paga</option></select></label>` : type === 'reserve' ? `${isNubankReserve ? '' : '<p class="pf-form-note">Aportes aumentam a reserva global. Resgates e impostos registrados aqui são descontados do saldo; gastos comuns não são abatidos automaticamente.</p>'}${reserveOperations}${currencyLocked ? '<p class="pf-form-note">A moeda fica bloqueada porque já existem movimentações neste histórico.</p>' : ''}` : '<input type="hidden" name="type" value="available">'}<label>Observações<textarea name="notes" rows="2" maxlength="300">${esc(item?.notes || '')}</textarea></label>`;
    }
    render();
    root.querySelector('.pf-modal input')?.focus();
  }
  function reserveOperationsMarkup(item) {
    const movements = [...(item.reserve_movements || [])].sort((a, b) => b.created_at.localeCompare(a.created_at) || b.movement_id.localeCompare(a.movement_id));
    const isNubankReserve = Domain.isNubankReserve(item);
    const isCdiReserve = Domain.isCdiReserve(item);
    const history = movements.length
      ? `<ol class="pf-reserve-history-list">${movements.map(movement => `<li class="${movement.type === 'expense' ? 'is-expense' : movement.type === 'interest' ? 'is-interest' : ''}"><span>${movement.type === 'withdrawal' ? 'Resgate' : movement.type === 'expense' ? 'Gasto' : movement.type === 'interest' ? 'Juros até a data' : 'Prejuízo: imposto menos lucro'}</span><strong>${money(movement.amount, movement.currency)}</strong><time datetime="${esc(movement.created_at)}">${esc(new Intl.DateTimeFormat('pt-BR', { dateStyle:'short', timeStyle:'short' }).format(new Date(movement.created_at)))}</time></li>`).join('')}</ol>`
      : `<p class="pf-empty-inline">Nenhuma movimentação registrada.</p>`;
    const operationsLabel = isNubankReserve ? 'Histórico do Saldo Nubank' : isCdiReserve ? 'Movimentações da reserva CDI' : 'Resgates e impostos desta reserva';
    const operations = isNubankReserve
      ? '<label class="pf-nubank-rule-indicator"><input type="checkbox" checked disabled aria-label="Regra de registrar reduções como gasto no histórico ativa">Reduções do saldo são registradas como Gasto no histórico</label>'
      : `<h3>${isCdiReserve ? 'Resgates, impostos e juros' : 'Resgates e impostos'}</h3><div class="pf-reserve-operation-row"><label>Valor do resgate<input name="withdrawal_amount" data-reserve-field="withdrawal" inputmode="decimal" placeholder="0,00" autocomplete="off"></label><button class="pf-icon-button pf-reserve-action" type="button" data-action="reserve-withdraw" data-id="${esc(item.item_id)}">Resgatar</button></div><div class="pf-reserve-operation-row"><label>Prejuízo: imposto menos lucro<input name="tax_amount" data-reserve-field="tax" inputmode="decimal" placeholder="0,00" autocomplete="off"></label><button class="pf-icon-button pf-reserve-action" type="button" data-action="reserve-deduct-tax" data-id="${esc(item.item_id)}">Deduzir impostos</button></div>${isCdiReserve ? `<div class="pf-reserve-operation-row"><label>Saldo atual do CDI<input name="cdi_current_balance" data-reserve-field="interest-balance" inputmode="decimal" placeholder="Ex.: 14.200,00" autocomplete="off"></label><button class="pf-icon-button pf-reserve-action pf-reserve-interest-action" type="button" data-action="reserve-calculate-interest" data-id="${esc(item.item_id)}">Calcular</button></div><p class="pf-form-note">Informe o saldo total atual da aplicação. O sistema registra somente a diferença positiva como juros até hoje, sem repetir juros já lançados.</p>` : ''}`;
    const historyTitle = isNubankReserve ? 'Histórico de gastos' : 'Histórico';
    return `<section class="pf-reserve-operations" aria-label="${operationsLabel}">${operations}<div class="pf-reserve-history"><h4>${historyTitle}</h4>${history}</div></section>`;
  }
  state.modal = null;

  async function createMonthFromDialog() {
    const select = root.querySelector('#pfPlanSource');
    await Storage.createMonth({ monthKey: state.monthKey, planSource: select?.value || 'defaults' });
    state.createMonthOpen = false;
    await loadMonth();
    toast(`Mês ${monthName(state.monthKey)} criado; realizados não foram copiados e a reserva global foi mantida.`);
  }
  async function moveCategory(id, direction) {
    const ordered = [...state.categories].sort((a, b) => a.sort_order - b.sort_order);
    const index = ordered.findIndex(category => category.category_id === id), target = index + Number(direction);
    if (index < 0 || target < 0 || target >= ordered.length) return;
    [ordered[index], ordered[target]] = [ordered[target], ordered[index]];
    for (let position = 0; position < ordered.length; position += 1) await Storage.saveCategory({ ...ordered[position], sort_order: position });
    await loadMonth();
  }

  async function recordReserveMovementFromModal(button, itemId, type) {
    const form = button.closest('form[data-form="reserve"]');
    if (!form) throw new Error('Abra uma contribuição da reserva antes de registrar a movimentação.');
    if (form.dataset.reserveBusy === 'true') return;
    const input = form.querySelector(`[data-reserve-field="${type}"]`);
    const value = parseAmount(input?.value);
    if (value == null || value <= 0) throw new Error('Informe um valor maior que zero.');
    const existing = state.funds.find(item => item.item_id === itemId && item.type === 'reserve');
    if (!existing) throw new Error('A contribuição global da reserva não foi encontrada.');
    const selectedCurrency = form.elements.namedItem('currency')?.value || existing.currency;
    if (selectedCurrency !== existing.currency) throw new Error('Salve a alteração de moeda antes de registrar uma movimentação.');
    form.dataset.reserveBusy = 'true';
    form.querySelectorAll('.pf-reserve-action').forEach(actionButton => { actionButton.disabled = true; });
    let recorded = false;
    try {
      await Storage.recordReserveMovement(itemId, type, value);
      recorded = true;
      await loadMonth();
      openModal('reserve', itemId);
      root.querySelector(`[data-reserve-field="${type}"]`)?.focus();
      toast(type === 'withdrawal' ? `${money(value, existing.currency)} resgatados da reserva ${existing.name}.` : `${money(value, existing.currency)} em impostos deduzidos da reserva ${existing.name}.`);
    } catch (error) {
      if (recorded) {
        toast('A movimentação foi gravada, mas a tela não atualizou. Recarregue a página para conferir o saldo e o histórico.', true);
        return;
      }
      form.dataset.reserveBusy = 'false';
      form.querySelectorAll('.pf-reserve-action').forEach(actionButton => { actionButton.disabled = false; });
      throw error;
    }
  }

  async function calculateCdiInterestFromModal(button, itemId) {
    const form = button.closest('form[data-form="reserve"]');
    if (!form) throw new Error('Abra a reserva CDI antes de calcular os juros.');
    if (form.dataset.interestBusy === 'true') return;
    const input = form.querySelector('[data-reserve-field="interest-balance"]');
    const currentBalance = parseAmount(input?.value);
    if (currentBalance == null) throw new Error('Informe o saldo atual da aplicação CDI.');
    const existing = state.funds.find(item => item.item_id === itemId && item.type === 'reserve');
    if (!Domain.isCdiReserve(existing)) throw new Error('O cálculo está disponível somente para a reserva chamada CDI.');
    const selectedCurrency = form.elements.namedItem('currency')?.value || existing.currency;
    if (selectedCurrency !== existing.currency) throw new Error('Salve a alteração de moeda antes de calcular os juros.');
    const draftName = form.elements.namedItem('name')?.value ?? existing.name;
    const draftNotes = form.elements.namedItem('notes')?.value ?? existing.notes;
    form.dataset.interestBusy = 'true';
    button.disabled = true;
    let recorded = false;
    try {
      const result = await Storage.recordReserveInterestToDate(itemId, currentBalance);
      recorded = true;
      await loadMonth();
      openModal('reserve', itemId);
      const refreshedForm = root.querySelector('form[data-form="reserve"]');
      if (refreshedForm) {
        refreshedForm.elements.namedItem('name').value = draftName;
        refreshedForm.elements.namedItem('notes').value = draftNotes;
        const interestInput = refreshedForm.querySelector('[data-reserve-field="interest-balance"]');
        if (interestInput) interestInput.value = amount(currentBalance);
        interestInput?.focus();
      }
      toast(result.movement
        ? `${money(result.movement.amount, result.movement.currency)} registrados como juros até hoje no histórico do CDI.`
        : 'Saldo do CDI conferido. Não há juros novos para registrar.');
    } catch (error) {
      if (recorded) {
        toast('Os juros foram registrados, mas a tela não atualizou. Reabra a reserva CDI para conferir o saldo e o histórico.', true);
        return;
      }
      form.dataset.interestBusy = 'false';
      button.disabled = false;
      throw error;
    }
  }

  async function applyNubankBalanceFromEnter(form, itemId) {
    if (form.dataset.balanceApplying === 'true' || form.dataset.saving === 'true') return;
    const existing = state.funds.find(item => item.item_id === itemId && item.type === 'reserve');
    if (!Domain.isNubankReserve(existing)) throw new Error('A regra de atualização por Enter está disponível somente para a reserva Saldo Nubank.');
    const selectedCurrency = form.elements.namedItem('currency')?.value || existing.currency;
    if (selectedCurrency !== existing.currency) throw new Error('Salve a alteração de moeda antes de atualizar o saldo pelo Enter.');
    const targetBalance = parseAmount(form.elements.namedItem('amount')?.value);
    if (targetBalance == null) throw new Error('Informe um saldo válido antes de pressionar Enter.');
    const draftName = form.elements.namedItem('name')?.value ?? existing.name;
    const draftNotes = form.elements.namedItem('notes')?.value ?? existing.notes;
    form.dataset.balanceApplying = 'true';
    const submitButton = form.querySelector('button[type="submit"]');
    if (submitButton) submitButton.disabled = true;
    let balanceSaved = false;
    try {
      const result = await Storage.saveNubankReserveBalance({ ...existing, amount:targetBalance, name:existing.name, notes:existing.notes, currency:existing.currency });
      balanceSaved = true;
      await loadMonth();
      openModal('reserve', itemId);
      const refreshedForm = root.querySelector('form[data-form="reserve"]');
      if (refreshedForm) {
        refreshedForm.elements.namedItem('name').value = draftName;
        refreshedForm.elements.namedItem('notes').value = draftNotes;
        refreshedForm.elements.namedItem('amount')?.focus();
      }
      toast(result.movement
        ? `Gasto de ${money(result.movement.amount, result.movement.currency)} incluído no histórico. O popup permaneceu aberto; clique em Salvar para fechar.`
        : 'Saldo atualizado sem redução; nenhum gasto novo foi incluído. O popup permaneceu aberto.');
    } catch (error) {
      form.dataset.balanceApplying = 'false';
      if (!balanceSaved && submitButton) submitButton.disabled = false;
      if (balanceSaved) {
        toast('O saldo e o histórico foram gravados, mas a tela não atualizou. Reabra o Saldo Nubank para conferir.', true);
        return;
      }
      throw error;
    }
  }

  root.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.isComposing) return;
    const input = event.target.closest?.('input[name="amount"]');
    const form = input?.closest('form[data-form="reserve"]');
    if (!form || !Domain.isNubankReserve(state.funds.find(item => item.item_id === form.dataset.id && item.type === 'reserve'))) return;
    event.preventDefault();
    applyNubankBalanceFromEnter(form, form.dataset.id).catch(error => toast(error.message || 'Não foi possível atualizar o saldo Nubank.', true));
  });

  root.addEventListener('click', async event => {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const { action, id, delta, direction } = button.dataset;
    try {
      if (action === 'set-view') { if (['month', 'quarter', 'consolidated'].includes(button.dataset.view) && state.viewMode !== button.dataset.view) { state.viewMode = button.dataset.view; if (state.viewMode === 'consolidated') startConsolidatedAtCurrentMonth(); state.createMonthOpen = false; await loadMonth(); } }
      else if (action === 'adjust-period-length') {
        const monthCount = state.periodMonthCount + Number(delta);
        if (monthCount < Domain.MIN_CONSOLIDATED_MONTH_COUNT || monthCount > consolidatedMonthLimit()) return;
        const previousMonthCount = state.periodMonthCount;
        state.periodMonthCount = monthCount;
        try { await loadMonth(); }
        catch (error) { state.periodMonthCount = previousMonthCount; toast(error.message || 'Não foi possível atualizar o consolidado.', true); render(); }
      }
      else if (action === 'period-shift') { state.monthKey = shiftMonth(state.monthKey, Number(delta) * (state.viewMode === 'quarter' ? 3 : 1)); state.createMonthOpen = false; await loadMonth(); }
      else if (action === 'current-period') { state.monthKey = localMonth(new Date()); state.createMonthOpen = false; await loadMonth(); }
      else if (action === 'toggle-create-month') { state.createMonthOpen = !state.createMonthOpen; render(); }
      else if (action === 'create-month') await createMonthFromDialog();
      else if (action === 'mark-expense-paid') {
        if (state.viewMode === 'consolidated') return;
        const entry = state.entries.find(item => item.entry_id === id);
        if (!entry || !isQuickPayCategory(entry.category_name)) throw new Error('Não encontrei esta despesa para marcar como paga.');
        if (entry.planned_amount == null || entry.planned_amount <= 0) throw new Error('Informe um valor planejado maior que zero antes de marcar esta despesa como paga.');
        await Storage.saveEntry(Domain.updateEntryAmount(entry, 'actual_amount', entry.planned_amount));
        await loadMonth();
        toast(`${entry.category_name}: ${money(entry.planned_amount, entry.currency)} lançado como pago e considerado no orçamento e na reserva global.`);
      }
      else if (action === 'reserve-withdraw') await recordReserveMovementFromModal(button, id, 'withdrawal');
      else if (action === 'reserve-deduct-tax') await recordReserveMovementFromModal(button, id, 'tax');
      else if (action === 'reserve-calculate-interest') await calculateCdiInterestFromModal(button, id);
      else if (action === 'new-category') openModal('category');
      else if (action === 'edit-category') openModal('category', id);
      else if (action === 'new-group') openModal('group');
      else if (action === 'edit-group') openModal('group', id);
      else if (action === 'toggle-group') { const item = state.groups.find(group => group.group_id === id); if (item) { await Storage.saveGroup({ ...item, active: !item.active }); await loadMonth(); } }
      else if (action === 'new-debt') openModal('debt');
      else if (action === 'edit-debt') openModal('debt', id);
      else if (action === 'new-fund') openModal('fund');
      else if (action === 'edit-fund') openModal('fund', id);
      else if (action === 'new-reserve') openModal('reserve');
      else if (action === 'edit-reserve') openModal('reserve', id);
      else if (action === 'close-modal') { if (event.target === button || event.target === button.closest('.pf-modal-backdrop')) { state.modal = null; render(); } }
      else if (action === 'move-category') await moveCategory(id, direction);
      else if (action === 'toggle-category') { const item = categoryById(id); if (item) { await Storage.saveCategory({ ...item, active: !item.active }); await loadMonth(); } }
      else if (action === 'delete-debt' && confirm('Remover esta dívida somente do mês atual? Os outros meses não serão alterados.')) { await Storage.deleteDebt(id); await loadMonth(); }
      else if (action === 'delete-fund' && confirm('Remover este saldo disponível somente do mês atual?')) { await Storage.deleteFund(id); await loadMonth(); }
      else if (action === 'delete-reserve' && confirm('Remover este aporte da reserva global? O saldo e os meses futuros serão recalculados; os gastos lançados serão preservados.')) { await Storage.deleteReserveContribution(id); await loadMonth(); }
    } catch (error) { toast(error.message || 'Não foi possível concluir a ação.', true); }
  });

  root.addEventListener('change', async event => {
    const monthCountControl = event.target.closest('[data-action="set-period-length"]');
    if (monthCountControl) {
      const monthCount = Number(monthCountControl.value);
      const monthCountLimit = consolidatedMonthLimit();
      if (!Number.isInteger(monthCount) || monthCount < Domain.MIN_CONSOLIDATED_MONTH_COUNT || monthCount > monthCountLimit) {
        monthCountControl.value = String(state.periodMonthCount);
        toast(`O consolidado pode mostrar de ${Domain.MIN_CONSOLIDATED_MONTH_COUNT} a ${monthCountLimit} meses neste intervalo.`, true);
        return;
      }
      if (monthCount === state.periodMonthCount) return;
      state.periodMonthCount = monthCount;
      try { await loadMonth(); }
      catch (error) { toast(error.message || 'Não foi possível atualizar o consolidado.', true); render(); }
      return;
    }
    const input = event.target.closest('[data-entry-id][data-entry-field]');
    if (!input) return;
    try {
      const value = parseAmount(input.value);
      let existing = state.entries.find(entry => entry.entry_id === input.dataset.entryId);
      if (!existing && input.dataset.entryRole === 'nubank-next-invoice' && value != null) {
        const monthKey = input.dataset.monthKey, category = categoryById(input.dataset.categoryId);
        if (!category) throw new Error('A categoria do Cartão Nub não foi encontrada.');
        let targetMonth = await Storage.readMonth(monthKey);
        if (!targetMonth.month) {
          await Storage.createMonth({ monthKey, planSource:'defaults' });
          targetMonth = await Storage.readMonth(monthKey);
        }
        existing = targetMonth.entries.find(entry => entry.category_id === category.category_id) || Domain.normalizeEntry({
          entry_id:`${monthKey}:${category.category_id}`, month_key:monthKey, category_id:category.category_id,
          category_name:category.name, group_id:category.group_id, group_name:groupName(category.group_id),
          currency:category.currency, planned_amount:category.default_plan, actual_amount:null,
        });
      }
      if (!existing) return;
      if (input.dataset.entryField === 'actual_amount' && !Domain.canEditActualForView(existing, state.viewMode, new Date())) {
        toast('Na aba Mensal, o Realizado pode ser alterado nos meses anteriores, no atual e no mês seguinte. O Consolidado permanece somente para leitura.', true);
        await loadMonth();
        return;
      }
      await Storage.saveEntry(Domain.updateEntryAmount(existing, input.dataset.entryField, value));
      await loadMonth();
    } catch (error) { toast(error.message, true); render(); }
  });

  root.addEventListener('submit', async event => {
    const form = event.target.closest('[data-form]');
    if (!form) return;
    event.preventDefault();
    if (form.dataset.saving === 'true' || form.dataset.balanceApplying === 'true') return;
    form.dataset.saving = 'true';
    const submitButton = form.querySelector('button[type="submit"]');
    if (submitButton) submitButton.disabled = true;
    const values = Object.fromEntries(new FormData(form).entries()), type = form.dataset.form, id = form.dataset.id;
    try {
      if (type === 'group') {
        const existing = state.groups.find(item => item.group_id === id);
        const group = { group_id: existing?.group_id || newId('group'), name: values.name, sort_order: existing?.sort_order ?? state.groups.length, active: values.active == null ? existing?.active ?? true : values.active === 'true' };
        if (existing) await Storage.saveGroup(group); else await Storage.createGroup(group);
      } else if (type === 'category') {
        const existing = categoryById(id);
        const category = { category_id: existing?.category_id || newId('category'), name: values.name, group_id: values.group_id, currency: values.currency, default_plan: parseAmount(values.default_plan), sort_order: existing?.sort_order ?? state.categories.length, active: existing?.active ?? true };
        if (existing) await Storage.saveCategory(category, { monthKey: state.viewMode === 'month' ? state.month?.month_key || null : null }); else await Storage.createCategory(category, { monthKey: state.month?.month_key || null });
      } else if (type === 'debt') {
        const existing = state.debts.find(item => item.item_id === id), itemId = existing?.item_id || newId('debt');
        const debt = { snapshot_id: `${state.monthKey}:${itemId}`, month_key: state.monthKey, item_id: itemId, name: values.name, amount: parseAmount(values.amount), currency: values.currency, status: values.status || 'open', notes: values.notes };
        if (existing) await Storage.saveDebt(debt); else await Storage.createDebt(debt);
      } else if (type === 'fund') {
        const existing = state.funds.find(item => item.item_id === id && item.type === 'available'), itemId = existing?.item_id || newId('fund');
        const fund = { snapshot_id: `${state.monthKey}:${itemId}`, month_key: state.monthKey, item_id: itemId, name: values.name, amount: parseAmount(values.amount), currency: values.currency, type:'available', notes: values.notes };
        if (existing) await Storage.saveFund(fund); else await Storage.createFund(fund);
      } else if (type === 'reserve') {
        const existing = state.funds.find(item => item.item_id === id && item.type === 'reserve'), itemId = existing?.item_id || newId('fund');
        const currency = values.currency || existing?.currency || 'BRL';
        if (existing?.reserve_movements?.length && currency !== existing.currency) throw new Error('A moeda não pode ser alterada depois de registrar movimentações na reserva.');
        const displayedAmount = parseAmount(values.amount);
        const reserveMovements = existing?.reserve_movements || [];
        const deductions = reserveMovements.filter(movement => movement.currency === currency && movement.type !== 'interest').reduce((total, movement) => total + movement.amount, 0);
        const recordedInterest = reserveMovements.filter(movement => movement.currency === currency && movement.type === 'interest').reduce((total, movement) => total + movement.amount, 0);
        const amount = existing ? Math.round(((displayedAmount ?? 0) + deductions - recordedInterest + Number.EPSILON) * 100) / 100 : displayedAmount;
        const fund = { snapshot_id: existing?.snapshot_id || `${state.monthKey}:${itemId}`, month_key: existing?.month_key || state.monthKey, item_id: itemId, name: values.name, amount:Domain.isNubankReserve(existing) && currency === existing.currency ? displayedAmount : amount, currency, type:'reserve', notes: values.notes };
        if (existing && Domain.isNubankReserve(existing) && currency === existing.currency) await Storage.saveNubankReserveBalance(fund);
        else if (existing) await Storage.saveReserveContribution(fund);
        else await Storage.createFund(fund);
      } else throw new Error('Formulário de lançamento não reconhecido.');
      state.modal = null;
      await loadMonth();
      toast(type === 'reserve' ? 'Aporte global da reserva salvo.' : 'Alterações salvas neste mês.');
    } catch (error) {
      form.dataset.saving = 'false';
      if (submitButton) submitButton.disabled = false;
      toast(error.message || 'Não foi possível salvar.', true);
    }
  });

  await loadMonth({ createCurrent: true });
  scheduleDailyPaceRefresh();
  async function refresh() {
    state.viewMode = 'month';
    state.monthKey = localMonth(new Date());
    await loadMonth();
  }
  return { unmount() { unsubscribeFinanceUpdates(); if (externalRefreshTimer != null) clearTimeout(externalRefreshTimer); if (dailyPaceRefreshTimer != null) clearTimeout(dailyPaceRefreshTimer); document.removeEventListener('visibilitychange', handleDailyPaceResume); window.removeEventListener('focus', handleDailyPaceResume); root.replaceChildren(); }, refresh, get state() { return state; } };
}
