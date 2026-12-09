// Serialize local pause evaluations, including manual rule evaluations.
export async function withLocalPauseLock(locks, task) {
  if (!locks?.request) throw new Error('Coordenação local de pausas indisponível.');
  return locks.request('hub:auto-pause:local-rule:v1', {ifAvailable: true}, async lock => {
    if (!lock) throw new Error('Outra avaliação de pausa está em andamento.');
    return task();
  });
}
