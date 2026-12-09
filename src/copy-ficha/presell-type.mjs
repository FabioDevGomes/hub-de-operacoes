// Registros anteriores à seleção de tipo pertencem ao fluxo de pop-up.
export const PRESELL_POPUP = 'popup';
export const PRESELL_ROBUST = 'robusta';

export function normalizePresellType(value) {
  if (value == null || value === '') return PRESELL_POPUP;
  if (value === PRESELL_POPUP || value === PRESELL_ROBUST) return value;
  throw new Error('Tipo de Pré-sell inválido.');
}

// Mantém a chave antiga do pop-up; a robusta recebe um escopo separado.
// Esta chave é apenas para dados específicos da versão, nunca para identificar
// a entrega perante a base central ou contas do Google Ads.
export function presellVersionScope(deliveryId, type) {
  const id = String(deliveryId || '').trim();
  if (!id) throw new Error('Selecione uma entrega.');
  return normalizePresellType(type) === PRESELL_POPUP ? id : `${id}::presell::robusta`;
}

export function presellTypeLabel(type) {
  return normalizePresellType(type) === PRESELL_ROBUST ? 'Pré-sell robusta' : 'Pré-sell pop-up';
}
