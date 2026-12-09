const PREVIEWS = 'hub.google-ads.campaign-creation.previews:v1';
const BATCHES = 'hub.google-ads.campaign-creation.batches:v1';
const DRAFTS = 'hub.google-ads.campaign-creation.drafts:v1';

function read(storage, key, fallback, field) {
  const raw = storage.getItem(key);
  if (raw === null) return fallback;
  let data;
  try { data = JSON.parse(raw); } catch { throw new Error('Armazenamento de ' + field + ' ilegível; dados preservados.'); }
  if (!data || data.schemaVersion !== 1 || !Array.isArray(data[field])) throw new Error('Formato de ' + field + ' não reconhecido; dados preservados.');
  return data;
}

function classify(preview, batches, drafts, cutoff) {
  const reasons = [];
  if (!preview || typeof preview !== 'object' || Array.isArray(preview) || typeof preview.id !== 'string' || !preview.id || typeof preview.draftId !== 'string' || !preview.draftId || !Array.isArray(preview.entries) || !preview.entries.length) return ['registro_invalido'];
  if (preview.batchId) reasons.push(batches.some(b => b.id === preview.batchId) ? 'vinculada_a_lote' : 'lote_ausente');
  if (preview.creationAuditLegacyHistory === true) reasons.push('historico_indeterminado');
  if (drafts.activeDraftId === preview.draftId) reasons.push('rascunho_ativo');
  if (preview.entries.some(entry => !entry || !Array.isArray(entry.creationAttempts))) reasons.push('tentativas_invalidas');
  else if (preview.entries.some(entry => entry.creationAttempts.length > 0)) reasons.push('possui_tentativas');
  const at = Date.parse(preview.invalidatedAt || '');
  if (!preview.invalidatedAt) reasons.push('nao_invalidada');
  else if (!Number.isFinite(at) || at > Date.now()) reasons.push('data_invalida');
  else if (at > cutoff) reasons.push('prazo_nao_atingido');
  return reasons;
}

function records(storage) {
  if (!storage || typeof storage.getItem !== 'function') throw new Error('Armazenamento indisponível.');
  const previews = read(storage, PREVIEWS, {schemaVersion:1,previews:[]}, 'previews');
  const batches = read(storage, BATCHES, {schemaVersion:1,batches:[]}, 'batches');
  const drafts = read(storage, DRAFTS, {schemaVersion:1,activeDraftId:'',drafts:[]}, 'drafts');
  if (new Set(previews.previews.map(p => p?.id)).size !== previews.previews.length) throw new Error('Prévia duplicada; dados preservados.');
  return {previews:previews.previews,batches:batches.batches,drafts};
}

function aggregate(storage, days, now) {
  const {previews,batches,drafts} = records(storage);
  const cutoff = now - days*86400000, summary = {}, fields = {}, candidates = {count:0,characters:0}, preserved = {count:0,characters:0};
  for (const p of previews) {
    const reasons = classify(p,batches,drafts,cutoff), size = JSON.stringify(p).length;
    const group = reasons.length ? preserved : candidates; group.count++; group.characters += size;
    for (const reason of reasons) summary[reason]=(summary[reason]||0)+1;
    for (const e of Array.isArray(p?.entries)?p.entries:[]) if(e && typeof e==='object'&&!Array.isArray(e)) for(const [key,value] of Object.entries(e)) {const n=JSON.stringify({[key]:value}).length;fields[key]=(fields[key]||0)+n;}
  }
  return {total:previews.length, candidates, preserved, preservationReasons:summary, entryFieldCharacters:fields, limitations:['Tamanhos em caracteres UTF-16 aproximados; a economia real depende da serialização.','Somente prévias invalidadas, sem lote, sem tentativas e sem rascunho ativo são candidatas; vínculos indiretos exigem verificação antes de qualquer exclusão.','Nenhuma alteração foi efetuada.']};
}

export function diagnoseCampaignPreviews(storage,args={}) {
  if (!args || typeof args !== 'object' || Array.isArray(args) || Object.keys(args).length) throw new Error('Parâmetros inválidos.');
  return {format:'hub-preview-diagnostic-v1',...aggregate(storage,30,Date.now())};
}
export function simulatePreviewRetention(storage,args={}) {
  if (!args || typeof args !== 'object' || Array.isArray(args) || Object.keys(args).some(k=>k!=='days') || !Number.isInteger(args.days) || args.days<1 || args.days>3650) throw new Error('Informe days entre 1 e 3650.');
  return {format:'hub-preview-retention-simulation-v1',policy:'invalidated_unlinked_without_attempts',days:args.days,...aggregate(storage,args.days,Date.now())};
}
