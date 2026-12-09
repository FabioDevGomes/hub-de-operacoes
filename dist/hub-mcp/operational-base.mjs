// Reproduce the Hub's operational view in memory; never persist the projection.
export function projectOperationalBase(base, database, sourceMode) {
  if (!base || typeof database?.operationalProjection !== 'function') throw new Error('A projeção operacional do Hub não está disponível.');
  let projected = database.operationalProjection(base, base.manifesto_atual);
  if (sourceMode === 'api') {
    if (typeof database.googleAdsApiOperationalProjection !== 'function') throw new Error('A projeção do Diário da API não está disponível.');
    projected = database.googleAdsApiOperationalProjection(projected);
  }
  if (!projected || !Array.isArray(projected.campanhas) || !Array.isArray(projected.diario)) throw new Error('A projeção operacional não contém o Diário esperado.');
  return projected;
}
