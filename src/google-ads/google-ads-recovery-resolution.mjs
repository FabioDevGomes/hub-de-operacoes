// Registra uma conferência posterior sem alterar a tentativa original.
export function normalizeRecoveryResolution(value, attempts) {
  if (value == null) return null;
  if (!value || typeof value !== 'object' || Array.isArray(value) || !Array.isArray(attempts)) return undefined;
  const attemptId=String(value.attemptId || ''), campaignId=String(value.campaignId || ''), checkedAt=String(value.checkedAtUtc || '');
  const matches=attempts.filter(attempt=>attempt.attemptId===attemptId);
  if (!/^[\w-]{1,120}$/.test(attemptId) || matches.length!==1 || !['uncertain','in_flight'].includes(matches[0].state)
      || attempts.at(-1)?.attemptId!==attemptId || !/^[1-9]\d{0,19}$/.test(campaignId)
      || value.campaignStatus!=='ENABLED' || !Number.isFinite(Date.parse(checkedAt))
      || Date.parse(checkedAt)<Date.parse(matches[0].startedAtUtc)) return undefined;
  return {attemptId,campaignId,campaignStatus:'ENABLED',checkedAtUtc:checkedAt};
}

