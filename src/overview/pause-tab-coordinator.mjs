// Recomeça apenas avaliações interrompidas antes de qualquer solicitação de pausa.
export function createPauseTabCoordinator({storage, locks, eligible, execute, notify = () => {}, key = 'hub:auto-pause:tab-coordinator:v1'}) {
  const lockName = `${key}:lock`;
  let stopped = false, reportedUncertain = false;
  const read = () => { const raw = storage.getItem(key); return raw ? JSON.parse(raw) : {}; };
  const write = value => storage.setItem(key, JSON.stringify(value));
  async function request(id) {
    if (!id || !locks?.request) throw new Error('Coordenação de pausas indisponível.');
    await locks.request(`${lockName}:state`, async () => {
      const state = read();
      if (state.pending !== id && state.running !== id && state.completed !== id) write({...state, pending: id});
    });
    return drain();
  }
  async function drain() {
    if (stopped || !eligible() || !locks?.request) return;
    return locks.request(lockName, {ifAvailable: true}, async lock => {
      if (!lock || stopped || !eligible()) return;
      let id;
      await locks.request(`${lockName}:state`, async () => {
        const state = read();
        if (state.running && state.phase !== 'preflight') { if (!reportedUncertain) { reportedUncertain = true; notify('A avaliação anterior ficou sem confirmação. Confira o estado das campanhas antes de retomar.'); } return; }
        if (state.running) {
          // O lock exclusivo já foi obtido: nenhuma outra aba executa esta avaliação.
          // O registro de fase é gravado antes da primeira alteração no Google Ads.
          state.interruptedBeforeMutation = state.running;
          state.pending ||= state.running;
          state.running = null;
        }
        reportedUncertain = false;
        if (!state.pending) return;
        id = state.pending;
        write({...state, pending: null, running: id, phase: 'preflight'});
      });
      if (!id) return;
      try {
        const markMutation = () => locks.request(`${lockName}:state`, async () => {
          const state = read();
          if (state.running !== id || !['preflight','mutation'].includes(state.phase)) throw new Error('Avaliação de pausa não está sob controle desta aba.');
          if (state.phase !== 'mutation') write({...state, phase: 'mutation'});
        });
        await execute(id, {markMutation});
        await locks.request(`${lockName}:state`, async () => {
          const state = read();
          if (state.running === id) write({...state, running: null, completed: id, phase: 'completed'});
        });
      } catch (error) {
        try {
          await locks.request(`${lockName}:state`, async () => {
            const state = read();
            if (state.running === id && state.phase === 'preflight') write({...state, phase: 'failed'});
          });
        } catch { /* Falha de persistência mantém o estado conservador disponível. */ }
        reportedUncertain = true;
        notify('A avaliação de pausa não foi concluída; confira o estado das campanhas antes de retomar.');
        throw error;
      }
    });
  }
  return {request, drain, stop() { stopped = true; }};
}
