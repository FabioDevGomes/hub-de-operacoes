export const DEFAULT_MILESTONES = [1, 3, null, null];

export function validateMilestones(values) {
  if (!Array.isArray(values) || values.length !== 4) throw Error('Informe quatro marcos.');
  let previous = 0, emptySeen = false;
  return values.map(value => {
    if (value === null || value === '') { emptySeen = true; return null; }
    if (emptySeen || !Number.isSafeInteger(value) || value <= previous) throw Error('Use números inteiros crescentes, sem intervalos vazios.');
    previous = value;
    return value;
  });
}

export function pendingMilestones(values, clicks, acknowledged = []) {
  const milestones = validateMilestones(values);
  if (!Number.isSafeInteger(clicks) || clicks < 0) return [];
  if (!Array.isArray(acknowledged)) throw Error('Histórico de alertas inválido.');
  return milestones.map((value, index) => ({ index, value })).filter(item => item.value !== null && item.value <= clicks && !acknowledged.includes(item.index));
}

export function acknowledgeReached(values, clicks, acknowledged = []) {
  return [...new Set([...acknowledged, ...pendingMilestones(values, clicks, acknowledged).map(item => item.index)])].sort((a,b) => a-b);
}
