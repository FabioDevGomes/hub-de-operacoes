export const LIFECYCLE_PREFIX = 'hub:campaign-delivery:lifecycle:v1:';
export const LIFECYCLE_STATUSES = Object.freeze({preparation:'Em preparação', monitoring:'Em acompanhamento', paused:'Pausada', closed:'Encerrada'});
const idValid = id => typeof id === 'string' && /^[A-Za-z0-9_-]{1,120}$/.test(id);
const keyFor = id => { if (!idValid(id)) throw Error('Identificador da entrega inválido.'); return LIFECYCLE_PREFIX + id; };

function parse(raw, id) {
  if (raw === null) return [];
  let data;
  try { data = JSON.parse(raw); } catch { throw Error('Registro de situação inválido; os dados foram preservados.'); }
  if (data?.schemaVersion !== 1 || data.deliveryId !== id || !Array.isArray(data.history) || !data.history.every(entry => Object.hasOwn(LIFECYCLE_STATUSES, entry?.status) && Number.isFinite(Date.parse(entry?.updatedAtUtc)))) throw Error('Registro de situação inválido; os dados foram preservados.');
  return data.history;
}

export function createLifecycleStore({central = false, storage = globalThis.localStorage, fetchImpl = globalThis.fetch, now = () => new Date().toISOString()} = {}) {
  async function request(path, data) {
    const response = await fetchImpl('/central' + path, {method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data),cache:'no-store'});
    if (!response.ok) throw Error(response.status === 409 ? 'A situação ou a base mudou em outra aba. Atualize a situação antes de salvar.' : 'Não foi possível acessar a base central.');
    return response.json();
  }
  async function read(id) {
    const key = keyFor(id);
    if (!central) { const raw = storage.getItem(key); return {id,raw,history:parse(raw,id)}; }
    const result = await request('/transaction/read', {operations:[{type:'local_get',input:{key}},{type:'delivery_get',input:{id}}]});
    const [row, delivery] = result?.results || [];
    if (!Number.isSafeInteger(result?.revision) || result.results.length !== 2 || row?.revision !== result.revision || delivery?.revision !== result.revision || !['present','absent'].includes(row?.state) || delivery?.state !== 'present' || delivery?.value?.removedAtUtc) throw Error('Entrega ou situação indisponível na base central.');
    const raw = row.state === 'present' ? row.value : null;
    if (raw !== null && typeof raw !== 'string') throw Error('Registro de situação inválido; os dados foram preservados.');
    return {id,raw,revision:result.revision,history:parse(raw,id)};
  }
  async function save(snapshot, status) {
    const id=snapshot?.id, key=keyFor(id);
    if (!Object.hasOwn(LIFECYCLE_STATUSES,status)) throw Error('Selecione uma situação válida.');
    const history=parse(snapshot.raw,id), updatedAtUtc=now();
    if (!Number.isFinite(Date.parse(updatedAtUtc))) throw Error('Data inválida.');
    if (history.at(-1)?.status === status) return snapshot;
    const value=JSON.stringify({schemaVersion:1,deliveryId:id,history:[...history,{status,updatedAtUtc}]});
    if (!central) {
      if (storage.getItem(key)!==snapshot.raw) throw Error('A situação mudou em outra aba. Atualize a situação antes de salvar.');
      storage.setItem(key,value);
      if (storage.getItem(key)!==value) throw Error('Não foi possível confirmar a situação salva.');
      return {id,raw:value,history:parse(value,id)};
    }
    if (!Number.isSafeInteger(snapshot.revision)) throw Error('Revisão central indisponível.');
    const input={key,value,expectedState:snapshot.raw===null?'absent':'present',...(snapshot.raw===null?{}:{expectedValue:snapshot.raw})};
    const result=await request('/transaction',{expectedRevision:snapshot.revision,operations:[{type:'local_put',input}]});
    if (!Number.isSafeInteger(result?.revision) || result.results?.length!==1 || result.results[0]?.revision!==result.revision) throw Error('Situação não confirmada na base central.');
    return {id,raw:value,revision:result.revision,history:parse(value,id)};
  }
  return {read,save};
}
