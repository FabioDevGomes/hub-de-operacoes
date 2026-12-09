// Planeja a retomada em memória: nunca cria ou altera campanhas.
const id = x => JSON.stringify([String(x.managerCustomerId || ''), String(x.customerId || ''), String(x.campaignName || '')]);
// Compara uma prévia parcial com as mesmas campanhas da reconstrução integral.
// Nunca acrescenta ou retira itens da prévia e exige correspondência integral de payload.
export function compararPreviaParcialRetomada(expected, entries) {
  if (!Array.isArray(expected) || !expected.length || !Array.isArray(entries)) return false;
  const byId=new Map();
  for(const entry of entries){const key=id(entry?.payload || {});if(byId.has(key))return false;byId.set(key,entry.payload);}
  const seen=new Set();
  return expected.every(payload=>{const key=id(payload||{});if(seen.has(key))return false;seen.add(key);const actual=byId.get(key);return Boolean(actual && JSON.stringify(actual)===JSON.stringify(payload));});
}
export function planejarRetomada({preview,batch,currentEntries}) {
  if (!preview?.id || !preview.batchId || preview.invalidatedAt || preview.batchId !== batch?.id || preview.id !== batch.previewId || preview.draftId !== batch.draftId || preview.creationAuditVersion !== 2 || preview.creationAuditBaseline !== true || preview.creationAuditLegacyHistory === true || !Number.isFinite(Date.parse(preview.creationAuditStartedAtUtc)) || !Array.isArray(preview.entries) || !Array.isArray(batch.campaigns) || !Array.isArray(currentEntries) || preview.entries.length !== currentEntries.length) throw Error('Prévia ou lote original não confirmado.');
  const index = (items, label) => {const m = new Map(); for (const item of items) { const k=id(item); if(m.has(k)) throw Error(label + ': identidade duplicada.'); m.set(k,item); } return m;};
  const current = index(currentEntries, 'Preparação'), linked = index(batch.campaigns, 'Lote'); index(preview.entries, 'Prévia');
  if ([...linked.keys()].some(k=>!preview.entries.some(e=>id(e)===k))) throw Error('O lote contém campanha ausente da prévia.');
  const ready=[], confirmed=[];
  for (const entry of preview.entries) {
    const key=id(entry), active=current.get(key), inBatch=linked.get(key), attempts=entry.creationAttempts;
    if (!active || !entry.payloadFingerprint || entry.payloadFingerprint!==active.payloadFingerprint || !Array.isArray(attempts)) throw Error('Preparação alterada ou histórico incompleto.');
    if (attempts.some(a=>!Number.isFinite(Date.parse(a.startedAtUtc)) || Date.parse(a.startedAtUtc)<Date.parse(preview.creationAuditStartedAtUtc))) throw Error('Histórico anterior ou inválido.');
    if (!attempts.length) {
      if (inBatch || entry.previewResult?.resultType==='existing') throw Error('Campanha sem tentativa já consta no lote ou na consulta anterior.');
      ready.push(active); continue;
    }
    const last=attempts.at(-1);
    const resolution=entry.creationResolution;
    const resolved=resolution && resolution.attemptId===last.attemptId && ['uncertain','in_flight'].includes(last.state) && resolution.campaignStatus==='ENABLED';
    const confirmedId=resolved?resolution.campaignId:last.campaignId, confirmedStatus=resolved?resolution.campaignStatus:last.campaignStatus;
    if ((!resolved && last.state!=='created') || !inBatch || String(confirmedId)!==String(inBatch.campaignId) || confirmedStatus!==inBatch.status || !['ENABLED','PAUSED'].includes(confirmedStatus)) throw Error('Há tentativa não reconciliada ou campanha divergente.');
    confirmed.push(inBatch);
  }
  return {batchId:batch.id,confirmed,ready};
}

// Acrescenta resultados novos sem reconstruir ou remover os já armazenados.
export function mesclarCampanhasConfirmadas(existing, additions) {
  if (!Array.isArray(existing) || !Array.isArray(additions)) throw Error('Campanhas inválidas.');
  const result=[...existing], byId=new Map(), byName=new Map();
  const insert=(c,previous)=>{
    if (!c || !/^[0-9]{10}$/.test(String(c.customerId||'')) || !/^[0-9]{10}$/.test(String(c.managerCustomerId||'')) || !/^[1-9]\d{0,19}$/.test(String(c.campaignId||'')) || !c.campaignName) throw Error('Campanha sem identificação suficiente.');
    const idKey=JSON.stringify([c.customerId,String(c.campaignId)]), nameKey=id(c);
    if(byId.has(idKey)||byName.has(nameKey)) {
      const prior=byId.get(idKey), sameName=byName.get(nameKey);
      if(previous || !prior || prior!==sameName || prior.managerCustomerId!==c.managerCustomerId || prior.campaignName!==c.campaignName) throw Error('Campanha duplicada ou conflitante.');
      return;
    }
    byId.set(idKey,c);byName.set(nameKey,c);if(!previous)result.push(c);
  };
  existing.forEach(c=>insert(c,true));additions.forEach(c=>insert(c,false));return result;
}

