export function deviceBidPreview(currentMultiplier, targetCpaMicros, percent) {
  if (typeof currentMultiplier !== 'number' || !Number.isFinite(currentMultiplier) || currentMultiplier < 0 || currentMultiplier > 10) throw new Error('Ajuste atual indisponível.');
  if (!Number.isInteger(percent) || (percent !== -100 && (percent < -90 || percent > 900))) throw new Error('Informe um ajuste entre −90% e +900%, ou −100% para excluir o dispositivo.');
  const target = Number(targetCpaMicros);
  if (!Number.isSafeInteger(target) || target <= 0) throw new Error('CPA desejado indisponível.');
  return { currentPercent: Math.round((currentMultiplier - 1) * 10000) / 100, percent, multiplier: 1 + percent / 100, currentTargetMicros: Math.round(target * currentMultiplier), newTargetMicros: Math.round(target * (1 + percent / 100)) };
}
