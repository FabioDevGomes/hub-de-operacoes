// Only entries with no previous submission can be resumed as new requests.
export async function selectUnsentActiveRecoveryEntries(preview, rows, fingerprint) {
  if (!preview?.batchId || preview.invalidatedAt || preview.creationAuditVersion!==2 || preview.creationAuditBaseline!==true
      || preview.creationAuditLegacyHistory===true || !Array.isArray(preview.entries) || !Array.isArray(rows)
      || preview.entries.length!==rows.length || typeof fingerprint!=='function') throw new Error('A trilha original não está disponível para retomada.');
  const key=e=>[e?.managerCustomerId,e?.customerId,e?.campaignName].map(x=>String(x||'')).join(':');
  const saved=new Map(preview.entries.map(item=>[key(item),item]));
  if(saved.size!==preview.entries.length || new Set(rows.map(row=>key(row.payload))).size!==rows.length)throw new Error('A prévia contém identificações repetidas.');
  if(rows.some(row=>row.state==='uncertain'))throw new Error('Confira as tentativas incertas antes de continuar.');
  const pending=[];
  for(const row of rows){
    const original=saved.get(key(row.payload));
    if(!original)throw new Error('Uma campanha não corresponde à prévia original.');
    if(!['pending','previewed'].includes(row.state))continue;
    if(row.payload?.initialStatus!=='ENABLED'||!Array.isArray(original.creationAttempts)||original.creationAttempts.length
        ||!Array.isArray(row.creationAttempts)||row.creationAttempts.length)throw new Error('Uma campanha selecionada já possui tentativa ou configuração divergente.');
    if(!original.payloadFingerprint || await fingerprint(row.payload)!==original.payloadFingerprint)throw new Error('Os dados de uma campanha mudaram; confira a prévia.');
    pending.push(row);
  }
  return pending;
}
