export const PAUSE_COORDINATION_KEY = 'hub:auto-pause:tab-coordinator:v1';
const lockName = `${PAUSE_COORDINATION_KEY}:lock`;

function read(storage) {
  const value = storage.getItem(PAUSE_COORDINATION_KEY);
  if (!value) return {};
  const state = JSON.parse(value);
  if (!state || typeof state !== 'object' || Array.isArray(state)) throw new Error('Estado de coordenação inválido.');
  return state;
}

export function pauseCoordinationState(storage) {
  const state = read(storage);
  return {running: state.running || null, pending: state.pending || null, completed: state.completed || null, phase: state.phase || null,
    recoveryPossible: Boolean(state.running && !state.pending && ['preflight', 'failed'].includes(state.phase)),
    limitation: state.running && !['preflight', 'failed'].includes(state.phase) ? 'Etapa desconhecida ou pedido de pausa iniciado; não é seguro retomar automaticamente.' : null};
}

export async function recoverInterruptedPause({storage, locks, archive}, args) {
  if (!args || typeof args.evaluation_id !== 'string' || !args.evaluation_id || args.evaluation_id.length > 128 || Object.keys(args).some(key => !['evaluation_id','retire_unknown'].includes(key)) || (args.retire_unknown !== undefined && args.retire_unknown !== true)) throw new Error('Informe exatamente o identificador da avaliação.');
  if (!locks?.request) throw new Error('Web Locks indisponível; recuperação recusada.');
  return locks.request(lockName, {ifAvailable:true}, async lock => {
    if (!lock) throw new Error('Há uma avaliação em execução; recuperação recusada.');
    return locks.request(`${lockName}:state`, async () => {
      const state = read(storage);
      if (state.running !== args.evaluation_id) throw new Error('A avaliação mudou ou já terminou; consulte novamente.');
      const retiring = args.retire_unknown === true;
      if (retiring ? state.phase != null : !['preflight','failed'].includes(state.phase)) throw new Error('A fase da avaliação não permite esta operação.');
      if (state.pending) throw new Error('Há outra avaliação pendente; recuperação recusada para não iniciá-la inesperadamente.');
      if (state.recoveryHistory !== undefined && !Array.isArray(state.recoveryHistory)) throw new Error('Histórico de recuperação inválido.');
      const prior = {...state}; delete prior.recoveryHistory;
      const next = {...state, running:null, phase:retiring?'retired-unknown':'recovered', recoveryHistory:[...(state.recoveryHistory || []), {at:new Date().toISOString(), outcome:retiring?'unknown-not-replayed':'preflight-recovered', previous:prior}]};
      let archiveLocation='coordination';
      try { storage.setItem(PAUSE_COORDINATION_KEY, JSON.stringify(next)); }
      catch (error) {
        if (!retiring || error?.name !== 'QuotaExceededError' || typeof archive !== 'function') throw error;
        // A cópia deve estar confirmada antes de reduzir o registro de coordenação.
        await archive({evaluationId:args.evaluation_id, at:new Date().toISOString(), outcome:'unknown-not-replayed', previous:state});
        const compact={...state, running:null};
        storage.setItem(PAUSE_COORDINATION_KEY, JSON.stringify(compact));
        archiveLocation='indexeddb';
      }
      return {recovered:true, evaluation_id:args.evaluation_id, pending:next.pending || null, phase:archiveLocation==='indexeddb'?(state.phase||null):next.phase, archiveLocation, note:retiring?'Avaliação antiga encerrada sem reexecução; resultado anterior desconhecido. Nenhuma pausa solicitada.':'Nenhuma pausa foi solicitada por esta operação.'};
    });
  });
}
