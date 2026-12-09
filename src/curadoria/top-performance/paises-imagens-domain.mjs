// Seleção da análise visual: preserva avaliações e separa seleção de elegibilidade.
export function selectionState({eligible = [], selected, assessments = [], additionalCountryCount = 0} = {}) {
  const allowed = [...new Set(eligible.map(x => String(x).trim().toUpperCase()).filter(Boolean))];
  const explicit = Array.isArray(selected);
  const chosen = explicit ? [...new Set(selected.map(x => String(x).trim().toUpperCase()))].filter(x => allowed.includes(x)).slice(0, 3) : allowed.length <= 3 && !additionalCountryCount ? allowed : [];
  const verified = new Set(assessments.filter(x => x.status).map(x => String(x.country).trim().toUpperCase()));
  return {eligible: allowed, selected: chosen, missing: chosen.filter(x => !verified.has(x)), done: chosen.filter(x => verified.has(x)).length, requiresSelection: !explicit && (allowed.length > 3 || additionalCountryCount > 0), complete: chosen.length > 0 && chosen.every(x => verified.has(x)) && (allowed.length <= 3 && !additionalCountryCount ? chosen.length === allowed.length : explicit)};
}
export function setSelection({eligible = [], selected = [], code, checked}) {
  const allowed = [...new Set(eligible.map(x => String(x).trim().toUpperCase()))];
  const country = String(code).trim().toUpperCase();
  if (!allowed.includes(country)) return {ok:false, selected, reason:'País não elegível'};
  const next = [...new Set(selected)].filter(x => x !== country);
  if (checked && next.length >= 3) return {ok:false, selected, reason:'Selecione até três países'};
  if (checked) next.push(country);
  return {ok:true, selected:next};
}
