export function deliveryPickerStatus(progress, duplicate = false) {
  if (!progress) return 'Andamento indisponível';
  if (progress.ambiguous || duplicate) return 'Necessita conferência';
  if (progress.complete) return 'Entrega completa';
  const completed = [
    ['curadoria', 'Curadoria concluída'],

    ['presell', 'Ficha e Pre-Sell concluídas'],
    ['campaign', 'Campanha concluída'],
  ].filter(([key]) => progress[key]).map(([,label]) => label);
  return completed.length ? completed.join(' · ') : 'Em andamento';
}
