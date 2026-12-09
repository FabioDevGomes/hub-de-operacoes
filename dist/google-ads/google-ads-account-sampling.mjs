// A validação de uma variação nunca é atribuída a outra campanha.
export function samplingGroups(entries) {
  const groups = new Map();
  for (const [index, entry] of entries.entries()) {
    const payload = entry?.payload || {};
    if (!payload.managerCustomerId || !payload.customerId) throw new Error('Conta ou MCC ausente.');
    // Nome e CPA diferem por campanha; todos os demais campos devem coincidir.
    const { campaignName, targetCpa, ...shared } = payload;
    const key = JSON.stringify(shared);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(index);
  }
  return [...groups.values()];
}

export function samplingPlan(entries) {
  const groups = samplingGroups(entries);
  const representatives = [];
  let coveredGroups = 0;
  for (const group of groups) {
    const failed = group.find(i => entries[i].state === 'preview_failed');
    if (failed !== undefined) {
      representatives.push(failed);
      continue;
    }
    if (group.some(i => entries[i].state === 'previewed'
      && entries[i].previewResult?.existing_campaign !== true
      && entries[i].previewResult?.campaign_name === entries[i].payload.campaignName)) {
      coveredGroups++;
      continue;
    }
    const candidate = group.find(i => ['pending', 'preview_stale', 'preview_failed'].includes(entries[i].state));
    if (candidate !== undefined) representatives.push(candidate);
  }
  return {groups, representatives, coveredGroups, complete: groups.length > 0 && coveredGroups === groups.length};
}

// Linhas pendentes são conferidas localmente; a validação da API permanece só na representante.
export function representativeCreationReady(entries) {
  if (!Array.isArray(entries) || !entries.length || entries.some(entry => !['previewed','pending','existing'].includes(entry.state))) return false;
  if (entries.every(entry => ['previewed','existing'].includes(entry.state))) return true;
  return samplingPlan(entries).complete;
}
