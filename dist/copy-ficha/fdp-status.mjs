const key = delivery => `hub:fdp:horarios:v1:${encodeURIComponent(delivery)}`;
export function lerHorariosFdp(storage, delivery) {
  if (!delivery) return { request: null, response: null };
  let saved;
  try { saved = JSON.parse(storage.getItem(key(delivery)) || '{}'); } catch { return { request: null, response: null }; }
  const valid = value => typeof value === 'string' && Number.isFinite(Date.parse(value)) ? value : null;
  return { request: valid(saved.request), response: valid(saved.response) };
}
export function registrarHorarioFdp(storage, delivery, operation, instant = new Date()) {
  if (!delivery || !['request','response'].includes(operation) || !(instant instanceof Date) || !Number.isFinite(instant.getTime())) throw new Error('Registro FDP inválido.');
  const saved = lerHorariosFdp(storage,delivery); saved[operation]=instant.toISOString(); storage.setItem(key(delivery),JSON.stringify(saved)); return saved;
}
export function formatarHorarioFdp(value, locale = 'pt-BR') {
  if (!value || !Number.isFinite(Date.parse(value))) return '';
  return new Intl.DateTimeFormat(locale,{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}).format(new Date(value));
}
export function registrarAtencaoFdp(storage, delivery, response) {
  if (!delivery || !response || !['parcial','bloqueada'].includes(response.situacao) || !Number.isInteger(response.fdpNumero) || response.fdpNumero<1 || !Array.isArray(response.pendencias)) throw new Error('Response FDP inválido.');
  const keyName=`hub:fdp:pendencias:v1:${encodeURIComponent(delivery)}`;
  const values=JSON.parse(storage.getItem(keyName)||'[]');if(!Array.isArray(values))throw new Error('Histórico FDP inválido.');
  const existing=values.find(x=>x.exchangeId===response.exchangeId && x.fdpNumero===response.fdpNumero);
  if(existing && JSON.stringify(existing)!==JSON.stringify(response))throw new Error('A resposta recebida foi alterada.');
  if(existing)return false;values.push(response);storage.setItem(keyName,JSON.stringify(values));return true;
}

const latestKey = delivery => `hub:fdp:ultima-response:v1:${encodeURIComponent(delivery)}`;
export function registrarUltimaResponseFdp(storage, delivery, response) {
  if (!delivery || !response || !['concluida','parcial','bloqueada'].includes(response.situacao) || !Number.isInteger(response.fdpNumero) || response.fdpNumero < 1 || typeof response.exchangeId !== 'string') throw new Error('Response FDP inválido.');
  const latest={idRequest:response.exchangeId,numero:response.fdpNumero,situacao:response.situacao,resumo:typeof response.resumo==='string'?response.resumo.trim():''};
  storage.setItem(latestKey(delivery),JSON.stringify(latest)); return latest;
}
export function lerUltimaResponseFdp(storage, delivery, reviews=[]) {
  if (!delivery) return null;
  try { const value=JSON.parse(storage.getItem(latestKey(delivery))||'null'); if(value && typeof value.resumo==='string') return value; } catch {}
  const last=reviews.filter(x=>x.campaignDeliveryId===delivery && Number.isInteger(x.fdpNumero)).at(-1);
  if (!last) return null;
  const match=last.id.match(/^(.*)-fdp-\d+$/);
  return {idRequest:match?.[1]||'',numero:last.fdpNumero,situacao:'concluida',resumo:typeof last.resumo==='string'?last.resumo:''};
}
