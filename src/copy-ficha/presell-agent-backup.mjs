export function makePresellAgentBackup(storage, jobs, now = new Date()) {
  if (!storage || !Number.isInteger(storage.length) || !Array.isArray(jobs)) throw new Error('Fontes do backup indisponíveis.');
  const values = {};
  for (let i=0; i<storage.length; i++) {
    const key = storage.key(i);
    if (key === 'hub:presell-agent-review:v1' || key?.startsWith('hub:presell-agent-selection:v1:')) {
      const raw = storage.getItem(key);
      if (typeof raw !== 'string') throw new Error('Registro de pré-sell indisponível.');
      JSON.parse(raw); values[key] = raw;
    }
  }
  return { schema:'hub-presell-agent-backup-v1', createdAtUtc:now.toISOString(), origin:globalThis.location?.origin || '', localStorage:values, deployJobs:jobs };
}
