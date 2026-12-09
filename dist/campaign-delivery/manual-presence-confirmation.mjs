import {campaignDeliverySettingsVerified,campaignSetSignature} from './progress-domain.mjs?v=13';
import {conferirMigracao} from '../google-ads/campanha-conferencia-migracao.mjs';

const BATCHES='hub.google-ads.campaign-creation.batches:v1';
const SNAPSHOTS='hub:campaign-snapshot:v1:';

function canonicalJson(value) {
  if(Array.isArray(value))return `[${value.map(canonicalJson).join(',')}]`;
  if(value&&typeof value==='object')return `{${Object.keys(value).sort().map(key=>`${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
  return JSON.stringify(value);
}

function jsonDifferencePaths(left,right,limit=12) {
  const paths=[];
  const visit=(a,b,path)=>{
    if(paths.length>=limit)return;
    if(a===b)return;
    if(Array.isArray(a)||Array.isArray(b)){
      if(!Array.isArray(a)||!Array.isArray(b)){paths.push(path||'(raiz)');return;}
      if(a.length!==b.length)paths.push(`${path||'(raiz)'}.length`);
      for(let i=0;i<Math.min(a.length,b.length)&&paths.length<limit;i++)visit(a[i],b[i],`${path}[${i}]`);
      return;
    }
    if(a&&b&&typeof a==='object'&&typeof b==='object'){
      const keys=[...new Set([...Object.keys(a),...Object.keys(b)])].sort();
      for(const key of keys){
        if(paths.length>=limit)break;
        if(!Object.hasOwn(a,key)||!Object.hasOwn(b,key))paths.push(`${path}.${key}`);
        else visit(a[key],b[key],`${path}.${key}`);
      }
      return;
    }
    paths.push(path||'(raiz)');
  };
  visit(left,right,'');
  return paths;
}

export function canConfirmPresenceManually(campaign) {
  return Boolean(campaign && campaign.source==='created' && campaign.verified===true
    && /^\d{10}$/.test(String(campaign.customerId||'')) && /^[1-9]\d*$/.test(String(campaign.campaignId||''))
    && String(campaign.campaignName||'').trim()
    && campaign.goalVerification?.noStandardGoals!==false
    && String(campaign.customConversionGoalName||'').trim() && String(campaign.conversionActionName||'').trim()
    && !campaignDeliverySettingsVerified(campaign));
}

export function resolveManualPresenceLink({deliveryId,batch,copyLink,progress}={}) {
  if(!deliveryId||!batch?.id||!campaignSetSignature(batch.campaigns))return null;
  if(copyLink?.batchId===batch.id&&copyLink.snapshotId)return {batchId:batch.id,snapshotId:copyLink.snapshotId};
  if(batch.formSnapshot?.__hub_campaign_delivery_source?.deliveryId===deliveryId)return {batchId:batch.id,snapshotId:''};
  if(progress?.deliveryId===deliveryId&&!progress.ambiguous&&progress.batch?.id===batch.id
    &&campaignSetSignature(progress.batch.campaigns)===campaignSetSignature(batch.campaigns))return {batchId:batch.id,snapshotId:''};
  return null;
}

function manualConfirmation(campaign,confirmedAt) {
  return {...campaign,manualPresenceConfirmation:{source:'user_manual',positiveGeoTargetType:'PRESENCE',confirmedAt}};
}

async function savePresenceFromSnapshotOnly({request,storage,deliveryId,batchId,snapshotId,customerId,campaignId,confirmedAt,centralRevision,local,localRaw}) {
  const snapshotRead=await request('/transaction/read',{expectedRevision:centralRevision,operations:[{type:'local_get',input:{key:SNAPSHOTS+snapshotId}}]});
  const row=snapshotRead?.results?.[0];
  if(snapshotRead?.revision!==centralRevision||snapshotRead.results?.length!==1||row?.revision!==centralRevision||row.state!=='present')throw Error('Cópia central da campanha não encontrada ou alterada durante a leitura.');
  const snapshot=JSON.parse(row.value),data=snapshot.data,campaigns=data?.createdCampaigns;
  const signature=campaignSetSignature(campaigns),state=data?.workflowStatus;
  if(snapshot.schemaVersion!==1||snapshot.batchId!==snapshotId||data?.deliveryId!==deliveryId
    ||state?.batchId!==batchId||!signature||state.campaignSet!==signature)throw Error('A cópia central não identifica um lote único desta entrega.');
  const same=campaign=>String(campaign.customerId)===String(customerId)&&String(campaign.campaignId)===String(campaignId);
  const matches=campaigns.filter(same);
  if(matches.length!==1||!canConfirmPresenceManually(matches[0]))throw Error('Esta campanha não está elegível para confirmação manual ou já foi confirmada.');
  const localCandidates=(local.batches||[]).filter(batch=>batch.id===batchId&&campaignSetSignature(batch.campaigns)===signature);
  if(localCandidates.length>1)throw Error('Há mais de uma cópia local deste lote. Nenhum dado foi alterado.');
  let nextLocal=null;
  if(localCandidates.length===1){
    const localBatch=localCandidates[0],sourceDeliveryId=localBatch.formSnapshot?.__hub_campaign_delivery_source?.deliveryId;
    if(sourceDeliveryId&&sourceDeliveryId!==deliveryId)throw Error('A cópia local deste lote aponta para outra entrega. Nenhum dado foi alterado.');
    const localCampaigns=localBatch.campaigns.filter(same);
    if(localCampaigns.length!==1||!canConfirmPresenceManually(localCampaigns[0]))throw Error('A cópia local da campanha não está elegível para confirmação manual.');
    const confirmedLocalCampaigns=localBatch.campaigns.map(campaign=>same(campaign)?manualConfirmation(campaign,confirmedAt):campaign);
    nextLocal={...local,batches:local.batches.map(batch=>batch===localBatch?{...batch,campaigns:confirmedLocalCampaigns}:batch)};
  }
  const confirmedCampaigns=campaigns.map(campaign=>same(campaign)?manualConfirmation(campaign,confirmedAt):campaign);
  const campaignSettings=confirmedCampaigns.every(campaignDeliverySettingsVerified);
  const nextSnapshot={...snapshot,savedAt:confirmedAt,data:{...data,createdCampaigns:confirmedCampaigns,workflowStatus:{...state,campaignSettings}}};
  if(storage.getItem(BATCHES)!==localRaw)throw Error('O lote local mudou durante a confirmação.');
  const written=await request('/transaction',{expectedRevision:centralRevision,operations:[
    {type:'local_put',input:{key:SNAPSHOTS+snapshotId,value:JSON.stringify(nextSnapshot),expectedState:'present',expectedValue:row.value}},
  ]});
  if(!Number.isSafeInteger(written?.revision)||written.results?.length!==1||written.results.some(result=>result?.revision!==written.revision))throw Error('Gravação da confirmação na cópia central não foi confirmada.');
  if(nextLocal){
    if(storage.getItem(BATCHES)!==localRaw)throw Error('Confirmação central salva; a cópia local mudou e requer atualização.');
    storage.setItem(BATCHES,JSON.stringify(nextLocal));
    if(storage.getItem(BATCHES)!==JSON.stringify(nextLocal))throw Error('Confirmação central salva, mas o navegador não confirmou a cópia local. Recarregue o Hub.');
  }
  return {changed:true,campaignName:matches[0].campaignName,campaignSettings};
}

// Salva a declaração do operador nas cópias central e local; não chama a API Google Ads.
export async function saveManualPresenceConfirmation({request,storage=globalThis.localStorage,deliveryId,batchId,snapshotId,progress,expectedRevision,customerId,campaignId,confirmedAt=new Date().toISOString()}) {
  if(!deliveryId||!batchId||(snapshotId!==undefined&&typeof snapshotId!=='string')||!Number.isFinite(Date.parse(confirmedAt)))throw Error('Entrega, lote ou cópia central inválidos.');
  const localRaw=storage?.getItem(BATCHES);
  if(typeof localRaw!=='string')throw Error('Lote local indisponível; atualize a entrega.');
  const local=JSON.parse(localRaw);
  if(!snapshotId&&(!Number.isSafeInteger(expectedRevision)||progress?.deliveryId!==deliveryId
    ||progress.ambiguous||progress.batch?.id!==batchId||!campaignSetSignature(progress.batch?.campaigns))) {
    throw Error('A tela não tem uma associação atual e única entre a entrega e este lote. Atualize a entrega antes de confirmar.');
  }
  const readInput={operations:[{type:'local_get',input:{key:BATCHES}}]};
  if(!snapshotId)readInput.expectedRevision=expectedRevision;
  const batchRead=await request('/transaction/read',readInput);
  const batchRow=batchRead?.results?.[0];
  if(!Number.isSafeInteger(batchRead?.revision)||batchRead.results?.length!==1||batchRow?.revision!==batchRead.revision||batchRow.state!=='present')throw Error('Lote central não encontrado.');
  const central=JSON.parse(batchRow.value);
  if(!snapshotId){
    if(expectedRevision!==batchRead.revision)throw Error('A revisão do lote mudou durante a conferência. Atualize a tela; nenhum dado foi alterado.');
    // A lista pode conter registros históricos com o mesmo ID. A verificação
    // abaixo seleciona pelo ID e pelo vínculo/assinatura do progresso atual,
    // exigindo um único resultado antes de gravar.
  }
  const progressIdentifiesBatch = batch => Boolean(progress?.deliveryId===deliveryId
    && !progress.ambiguous && progress.batch?.id===batch?.id
    && campaignSetSignature(progress.batch.campaigns)===campaignSetSignature(batch?.campaigns));
  const matches=(central.batches||[]).filter(batch=>batch.id===batchId&&(snapshotId
    ? batch.draftId===snapshotId
    : batch.formSnapshot?.__hub_campaign_delivery_source?.deliveryId===deliveryId
      ||progressIdentifiesBatch(batch)));
  if(snapshotId&&matches.length===0)return savePresenceFromSnapshotOnly({request,storage,deliveryId,batchId,snapshotId,customerId,campaignId,confirmedAt,centralRevision:batchRead.revision,local,localRaw});
  if(matches.length!==1)throw Error('Lote ou vínculo da entrega ambíguo.');
  const batch=matches[0];
  const localMatches=(local.batches||[]).filter(item=>item.id===batchId&&(snapshotId
    ? item.draftId===snapshotId
    : item.formSnapshot?.__hub_campaign_delivery_source?.deliveryId===deliveryId
      ||progressIdentifiesBatch(item)));
  if(localMatches.length!==1)throw Error('A cópia local não contém um único lote desta entrega. Nenhum dado foi alterado.');
  if(canonicalJson(localMatches[0])!==canonicalJson(batch)){
    const paths=jsonDifferencePaths(localMatches[0],batch);
    throw Error(`O lote desta entrega diverge entre as cópias em ${paths.join(', ')}${paths.length===12?' (mais diferenças omitidas)':''}. Nenhum dado foi alterado; reconcilie este lote antes de confirmar.`);
  }
  if(!snapshotId){
    const directlyLinked=batch.formSnapshot?.__hub_campaign_delivery_source?.deliveryId===deliveryId;
    const progressLinked=progress?.deliveryId===deliveryId&&!progress.ambiguous
      &&progress.batch?.id===batchId;
    if(!directlyLinked&&!progressLinked)throw Error('O lote recuperado não está vinculado à entrega selecionada.');
    const signature=campaignSetSignature(batch.campaigns);
    if(!signature)throw Error('A lista de campanhas do lote recuperado é inválida.');
    const same=c=>String(c.customerId)===String(customerId)&&String(c.campaignId)===String(campaignId);
    const localCampaignMatches=batch.campaigns.filter(same);
    if(localCampaignMatches.length!==1||!canConfirmPresenceManually(localCampaignMatches[0]))throw Error('Esta campanha não está elegível para confirmação manual ou já foi confirmada.');
    const confirmedCampaigns=batch.campaigns.map(c=>same(c)?manualConfirmation(c,confirmedAt):c);
    const nextCentral={...central,batches:central.batches.map(item=>item===batch?{...item,campaigns:confirmedCampaigns}:item)};
    if(storage.getItem(BATCHES)!==localRaw)throw Error('O lote local mudou durante a confirmação.');
    const localBatch=localMatches[0];
    const nextLocal={...local,batches:local.batches.map(item=>item===localBatch?{...item,campaigns:confirmedCampaigns}:item)};
    const written=await request('/transaction',{expectedRevision:batchRead.revision,operations:[
      {type:'local_put',input:{key:BATCHES,value:JSON.stringify(nextCentral),expectedState:'present',expectedValue:batchRow.value}},
    ]});
    if(!Number.isSafeInteger(written?.revision)||written.results?.length!==1||written.results.some(row=>row?.revision!==written.revision))throw Error('Gravação do lote central não foi confirmada.');
    if(storage.getItem(BATCHES)!==localRaw)throw Error('Confirmação central salva; o lote local mudou e requer atualização.');
    storage.setItem(BATCHES,JSON.stringify(nextLocal));
    if(storage.getItem(BATCHES)!==JSON.stringify(nextLocal))throw Error('Confirmação central salva, mas o navegador não confirmou a cópia local. Recarregue o Hub.');
    return {changed:true,campaignName:localCampaignMatches[0].campaignName,campaignSettings:confirmedCampaigns.every(campaignDeliverySettingsVerified)};
  }
  if(batch.draftId!==snapshotId)throw Error('A cópia central não corresponde ao lote selecionado.');
  const snapshotRead=await request('/transaction/read',{expectedRevision:batchRead.revision,operations:[{type:'local_get',input:{key:SNAPSHOTS+snapshotId}}]});
  const snapshotRow=snapshotRead?.results?.[0];
  if(snapshotRead?.revision!==batchRead.revision||snapshotRead.results?.length!==1||snapshotRow?.revision!==batchRead.revision||snapshotRow.state!=='present')throw Error('Cópia central não encontrada ou alterada durante a leitura.');
  const snapshot=JSON.parse(snapshotRow.value);
  if(snapshot.schemaVersion!==1||snapshot.batchId!==snapshotId||snapshot.data?.deliveryId!==deliveryId
    ||snapshot.data?.localBatchProvenance?.batchId!==batchId)throw Error('A campanha não corresponde à entrega selecionada.');
  // A comparação é limitada ao lote desta entrega; gravações seguintes preservam
  // separadamente quaisquer outros lotes que existam em cada cópia.
  const localScope={...local,batches:[localMatches[0]]},centralScope={...central,batches:[batch]};
  const copyCheck=conferirMigracao({local:localScope,central:centralScope,copia:snapshot,deliveryId,batchId,linkedDraftDeliveryId:deliveryId});
  if(copyCheck.status!=='convergente')throw Error('As cópias do lote divergiram; nenhuma confirmação foi gravada.');
  const localCampaigns=batch.campaigns||[],centralCampaigns=snapshot.data.createdCampaigns||[];
  if(!campaignSetSignature(localCampaigns)||campaignSetSignature(localCampaigns)!==campaignSetSignature(centralCampaigns)
    ||localCampaigns.length!==centralCampaigns.length)throw Error('A lista de campanhas não coincide entre as cópias.');
  const same=c=>String(c.customerId)===String(customerId)&&String(c.campaignId)===String(campaignId);
  const localCampaignMatches=localCampaigns.filter(same),copyMatches=centralCampaigns.filter(same);
  if(localCampaignMatches.length!==1||copyMatches.length!==1||!canConfirmPresenceManually(localCampaignMatches[0])||!canConfirmPresenceManually(copyMatches[0]))throw Error('Esta campanha não está elegível para confirmação manual ou já foi confirmada.');
  const confirmedBatchCampaigns=localCampaigns.map(c=>same(c)?manualConfirmation(c,confirmedAt):c);
  const confirmedCopyCampaigns=centralCampaigns.map(c=>same(c)?manualConfirmation(c,confirmedAt):c);
  const batches=central.batches.map(item=>item.id===batchId&&item.draftId===snapshotId?{...item,campaigns:confirmedBatchCampaigns}:item);
  const nextBatchStore={...central,batches};
  const state=snapshot.data.workflowStatus;
  if(!state||state.batchId!==batchId||state.campaignSet!==campaignSetSignature(centralCampaigns))throw Error('O estado da entrega central está incompleto; atualize antes de confirmar.');
  const nextSettings=confirmedCopyCampaigns.every(campaignDeliverySettingsVerified);
  const nextSnapshot={...snapshot,savedAt:confirmedAt,data:{...snapshot.data,createdCampaigns:confirmedCopyCampaigns,
    workflowStatus:{...state,campaignSettings:nextSettings}}};
  // A origem local permanece preservada; a conferência de migração permite somente este campo aditivo.
  const nextLocal={...local,batches:local.batches.map(item=>item.id===batchId&&item.draftId===snapshotId?{...item,campaigns:confirmedBatchCampaigns}:item)};
  if(storage.getItem(BATCHES)!==localRaw)throw Error('O lote local mudou durante a confirmação.');
  const nextCentralRaw=JSON.stringify(nextBatchStore),nextSnapshotRaw=JSON.stringify(nextSnapshot);
  const written=await request('/transaction',{expectedRevision:snapshotRead.revision,operations:[
    {type:'local_put',input:{key:BATCHES,value:nextCentralRaw,expectedState:'present',expectedValue:batchRow.value}},
    {type:'local_put',input:{key:SNAPSHOTS+snapshotId,value:nextSnapshotRaw,expectedState:'present',expectedValue:snapshotRow.value}},
  ]});
  if(!Number.isSafeInteger(written?.revision)||written.results?.length!==2||written.results.some(row=>row?.revision!==written.revision))throw Error('Gravação das cópias não foi confirmada.');
  if(storage.getItem(BATCHES)!==localRaw)throw Error('Confirmação central salva; o lote local mudou e requer atualização.');
  storage.setItem(BATCHES,JSON.stringify(nextLocal));
  if(storage.getItem(BATCHES)!==JSON.stringify(nextLocal))throw Error('Confirmação central salva, mas o navegador não confirmou a cópia local. Recarregue o Hub.');
  return {changed:true,campaignName:localCampaignMatches[0].campaignName,campaignSettings:nextSettings};
}
