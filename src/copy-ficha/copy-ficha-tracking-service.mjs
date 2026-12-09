import {
  normalizeTrackingDomainInput,
  normalizeTrackingPlatform,
  normalizeTrackingProductKey,
  normalizeTrackingProductLabel,
} from '../tracking/tracking-domain-admin.mjs?v=11';
import {fetchTrackingDomains,addTrackingDomain} from '../tracking/tracking-service.mjs?v=25';
import {readTrackingDomainAdminToken} from '../tracking/tracking-token-storage.mjs?v=1';
import {buildTrackingProductLabel,normalizeTrackingAccountId} from './copy-ficha-tracking-domain.mjs?v=1';

function normalizeTarget(tracking){
  const hostname=normalizeTrackingDomainInput(tracking.hostname);
  const platform=normalizeTrackingPlatform(tracking.platform);
  if(!['clickbank','gurumedia'].includes(platform))throw new Error('Selecione ClickBank ou GuruMedia para esta Track.');
  const accountId=normalizeTrackingAccountId(tracking.accountId);
  const productName=normalizeTrackingProductLabel(tracking.productName).trim();
  const productLabel=buildTrackingProductLabel(productName,accountId);
  const productKey=normalizeTrackingProductKey(productLabel);
  return {hostname,platform,productKey,productLabel,productName,accountId};
}

function configuredToken(readToken){
  const tokenState=readToken();
  if(!tokenState.token){
    throw new Error(tokenState.invalid
      ?'O token administrativo de domínios salvo está inválido. Corrija-o em Integrações → Tracker Global.'
      :'Configure o token administrativo de domínios em Integrações → Tracker Global antes de criar a Pre-Sell com tracking.');
  }
  return tokenState.token;
}

export async function preparePresellTrackingBatch(trackings,{
  readToken=readTrackingDomainAdminToken,
  fetchDomains=fetchTrackingDomains,
  addDomain=addTrackingDomain,
}={}){
  const targets=(Array.isArray(trackings)?trackings:[]).filter(tracking=>tracking?.enabled).map(normalizeTarget);
  if(!targets.length)return {targets:[],commit:async()=>[]};
  const hostnames=new Set(), accountsByKey=new Map();
  for(const target of targets){
    if(hostnames.has(target.hostname))throw new Error(`O domínio ${target.hostname} foi informado para mais de uma conta. Cada página/Track do lote precisa de um domínio público exclusivo.`);
    hostnames.add(target.hostname);
    const prior=accountsByKey.get(target.productKey);
    if(prior && prior!==target.accountId)throw new Error('As contas selecionadas geram a mesma chave de Track porque têm os mesmos quatro últimos dígitos. Revise a identificação das Tracks antes de continuar.');
    accountsByKey.set(target.productKey,target.accountId);
  }
  const token=configuredToken(readToken);
  const domains=await fetchDomains(token);
  const plans=targets.map(target=>{
    const matches=domains.filter(domain=>domain.hostname===target.hostname);
    if(matches.length>1)throw new Error(`A Track ${target.hostname} possui registros ambíguos; revise antes de continuar.`);
    const existing=matches[0];
    if(existing&&(existing.productKey!==target.productKey||existing.platform!==target.platform)){
      throw new Error(`O domínio ${target.hostname} já está vinculado à Track “${existing.productLabel||existing.productKey}” (${existing.platform}). Para evitar substituir essa configuração, escolha outro domínio ou ajuste a Track em Tracker Global.`);
    }
    return {...target,action:existing?'reuse':'register'};
  });
  return {
    targets:plans,
    commit:async()=>{
      const committed=[];
      try{
        for(const plan of plans){
          // A configuração pode ter mudado durante a confirmação do usuário.
          const current=(await fetchDomains(token)).filter(domain=>domain.hostname===plan.hostname);
          if(current.length>1)throw new Error(`A Track ${plan.hostname} possui registros ambíguos; nenhuma alteração foi feita neste domínio.`);
          if(current.length===1){
            if(current[0].productKey!==plan.productKey||current[0].platform!==plan.platform)throw new Error(`A Track ${plan.hostname} mudou após a análise. Revise a configuração antes de continuar.`);
            committed.push({...plan,outcome:'reused'});
            continue;
          }
          if(plan.action==='reuse')throw new Error(`A Track ${plan.hostname} deixou de existir após a análise. Analise novamente antes de continuar.`);
          const saved=await addDomain(token,plan.hostname,{productKey:plan.productKey,productLabel:plan.productLabel,platform:plan.platform});
          const confirmedHosts=[...saved.added,...saved.updated,...saved.alreadyAllowed];
          if(saved.productKey!==plan.productKey||saved.platform!==plan.platform||!confirmedHosts.includes(plan.hostname)){
            throw new Error(`O servidor não confirmou a Track esperada para ${plan.hostname}.`);
          }
          committed.push({...plan,outcome:'registered'});
        }
      }catch(error){
        error.committedRegistrations=committed;
        throw error;
      }
      return committed;
    },
  };
}

export async function preparePresellTracking(tracking,options={}){
  if(!tracking?.enabled)return null;
  const batch=await preparePresellTrackingBatch([tracking],options);
  const plan=batch.targets[0];
  return {
    ...plan,
    commit:async()=> (await batch.commit())[0],
  };
}
