// Reconstrói as linhas da prévia, distinguindo tentativas incertas de itens não enviados.
export function buildActiveRecoveryEntries(preview, campaigns = []) {
  if (!Array.isArray(preview?.entries) || !preview.entries.length || !Array.isArray(campaigns)
      || !preview.entries.some(entry=>entry.recoveryPayload?.initialStatus==='ENABLED')) return null;
  const key=x=>[x?.managerCustomerId,x?.customerId,x?.campaignName].map(value=>String(value||'')).join(':');
  const keys=preview.entries.map(key);
  if(new Set(keys).size!==keys.length)throw new Error('A prévia contém campanhas com identificação repetida.');
  return preview.entries.map(saved=>{
    const attempts=saved.creationAttempts || [],last=attempts.at(-1),matches=campaigns.filter(c=>key(c)===key(saved));
    if(matches.length>1)throw new Error('O lote contém campanhas com identificação repetida.');
    const linked=matches[0];
    let state;
    if(linked && last?.state==='created' && String(last.campaignId)===String(linked.campaignId))state='created';
    else if(last)state=last.state==='failed'&&!linked?'failed':'uncertain';
    else if(saved.state==='existing')state='existing';
    else state=saved.previewResult?'previewed':'pending';
    return {payload:saved.recoveryPayload || {managerCustomerId:saved.managerCustomerId,customerId:saved.customerId,campaignName:saved.campaignName},
      accountName:saved.accountName,percent:saved.percent,state,result:state==='created'?linked:null,
      payloadFingerprint:saved.payloadFingerprint,currentPayloadFingerprint:saved.payloadFingerprint,
      savedPreviewResult:saved.previewResult,errorMessage:last?.errorMessage || (state==='uncertain'?'A criação precisa ser conferida antes de qualquer repetição.':''),
      diagnostic:last?.diagnostic || null,creationAttempts:attempts};
  });
}
