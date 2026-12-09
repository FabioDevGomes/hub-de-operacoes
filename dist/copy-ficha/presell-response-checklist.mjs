export const PRESELL_CHECKLIST_FIELDS = Object.freeze(['imagem','preenchimento','enquadramento','desktop_fechado','desktop_aberto','celular_fechado','celular_aberto','previa']);
export function validatePresellChecklist(value, {requireComplete = false} = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Lista de verificação da Response ausente.');
  const result = {};
  for (const key of PRESELL_CHECKLIST_FIELDS) {
    const entry=value[key];
    if (!entry || !['concluido','pendente'].includes(entry.situacao) || typeof entry.observacao !== 'string' || entry.observacao.length > 1000) throw new Error('Verificação inválida: '+key+'.');
    if (entry.situacao === 'pendente' && !entry.observacao.trim()) throw new Error('Informe a pendência: '+key+'.');
    if (requireComplete && entry.situacao !== 'concluido') throw new Error('Verificação pendente: '+key+'.');
    result[key]={situacao:entry.situacao,observacao:entry.observacao.trim()};
  }
  return result;
}
