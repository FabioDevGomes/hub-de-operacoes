// Planejamento somente de leitura; o chamador decide como persistir o resultado.
export function planejarReconciliacaoConfirmada({batch,central,previews}) {
  const campaigns=batch?.campaigns,centralCampaigns=central?.data?.createdCampaigns;
  if(!Array.isArray(campaigns)||!Array.isArray(centralCampaigns)||!Array.isArray(previews)||batch.draftId!==central.batchId) throw Error('Lote ou cópia central indisponível.');
  const key=c=>String(c.customerId)+':'+String(c.campaignId);
  const localKeys=campaigns.map(key),remoteKeys=centralCampaigns.map(key);
  if(new Set(localKeys).size!==localKeys.length||new Set(remoteKeys).size!==remoteKeys.length||localKeys.some(k=>!remoteKeys.includes(k))) throw Error('As campanhas existentes das cópias divergem.');
  if(campaigns.some(c=>{const other=centralCampaigns.find(x=>key(x)===key(c));return !other||other.managerCustomerId!==c.managerCustomerId||other.campaignName!==c.campaignName}))throw Error('A identidade das campanhas existentes diverge.');
  const additions=centralCampaigns.filter(c=>!localKeys.includes(key(c)));
  if(additions.length!==1)throw Error('A cópia central precisa conter exatamente uma campanha adicional.');
  const c=additions[0];
  if(c.source!=='created'||c.verified!==true||c.status!=='ENABLED'||c.campaignChannelType!=='SEARCH'||c.adGroupStatus!=='ENABLED'||!/^\d{10}$/.test(String(c.customerId))||!/^\d{10}$/.test(String(c.managerCustomerId))||!(/^[1-9]\d*$/.test(String(c.campaignId)))||!(/^[1-9]\d*$/.test(String(c.adGroupId)))||!c.campaignName||campaigns.some(x=>x.customerId===c.customerId&&x.campaignName===c.campaignName))throw Error('Campanha central não está identificada com segurança.');
  const identity=e=>e.managerCustomerId===c.managerCustomerId&&e.customerId===c.customerId&&e.campaignName===c.campaignName;
  const original=previews.find(p=>p.id===batch.previewId&&p.batchId===batch.id&&p.draftId===batch.draftId);
  const matches=original?.entries?.filter(identity)||[];
  if(matches.length!==1||!/^[a-f0-9]{64}$/i.test(matches[0].payloadFingerprint||''))throw Error('A campanha não corresponde à prévia original.');
  const attempts=previews.filter(p=>p.draftId===batch.draftId).flatMap(p=>(p.entries||[]).filter(e=>identity(e)&&e.payloadFingerprint===matches[0].payloadFingerprint).flatMap(e=>(e.creationAttempts||[]).filter(a=>a.state==='created'&&String(a.campaignId)===String(c.campaignId)&&a.campaignStatus==='ENABLED')));
  const unique=new Map(attempts.map(a=>[a.attemptId,a]));
  if(unique.size!==1)throw Error('O histórico não confirma uma única tentativa de criação correspondente.');
  return {campaign:c,originalPreviewId:original.id,attempt:[...unique.values()][0]};
}
