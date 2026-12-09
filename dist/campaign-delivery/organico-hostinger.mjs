import {isHostingerSubdomain} from '../hostinger/hostinger-site-filter.mjs?v=6';
export function normalizeHostingerDestinations(payload) {
 if(!payload || typeof payload!=='object' || !Array.isArray(payload.sites)) throw Error('Dados locais dos sites ilegíveis.');
 const entries=payload.sites.filter(site=>site && typeof site.domain==='string' && site.domain.trim() && ['habilitado','active','enabled'].includes(String(site.status||'').trim().toLowerCase()) && !isHostingerSubdomain(site,payload.sites)).map(site=>({domain:site.domain.trim(),account:typeof site.username==='string'&&site.username.trim()?site.username.trim():'Conta não informada'}));
 const unconfirmed=payload.sites.filter(site=>site && typeof site.domain==='string' && site.domain.trim() && !isHostingerSubdomain(site,payload.sites) && !String(site.status||'').trim()).length;
 const date=typeof payload.checkedAtUtc==='string'?new Date(payload.checkedAtUtc):new Date(NaN);
 return {entries,unconfirmed,checkedAt:Number.isFinite(date.getTime())?date:null};
}
export async function getHostingerDestinations(fetcher=globalThis.fetch) {
 let response;try{response=await fetcher('/api/hostinger/sites-cache',{method:'GET',cache:'no-store',credentials:'same-origin',headers:{Accept:'application/json'}})}catch{throw Error('Não foi possível acessar o servidor local do Hub.')}
 let payload;try{payload=await response.json()}catch{throw Error('A resposta local dos sites está ilegível.')}
 if(!response.ok){if(typeof payload?.error==='string'&&/lista local de sites Hostinger está ilegível/i.test(payload.error))throw Error('A lista local de sites está ilegível. Atualize os sites na configuração Hostinger.');throw Error('Não foi possível consultar a lista local de sites.');}
 return normalizeHostingerDestinations(payload);
}
export function mountHostingerDestinations(root,{fetcher=globalThis.fetch}={}) {
 const section=root.querySelector('#organicHostinger'),status=root.querySelector('#organicHostingerStatus'),list=root.querySelector('#organicHostingerList'),button=root.querySelector('#organicHostingerReload');
 if(!section||!status||!list||!button)return false;
 let serial=0;
 async function load(){const request=++serial;button.disabled=true;status.textContent='Consultando a lista local…';try{const {entries,unconfirmed,checkedAt}=await getHostingerDestinations(fetcher);if(request!==serial)return;list.replaceChildren();for(const entry of entries){const row=root.createElement('li'),domain=root.createElement('strong'),account=root.createElement('span');domain.textContent=entry.domain;account.textContent=entry.account;row.append(domain,account);list.append(row)}const when=checkedAt?new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short'}).format(checkedAt):'Data da consulta não informada';status.textContent=entries.length?`${entries.length} domínio(s) principal(is) com status habilitado no cache · ${when}.`:`Nenhum domínio principal com status habilitado no cache · ${when}. Atualize os sites na configuração Hostinger.`;if(unconfirmed)status.textContent+=` ${unconfirmed} domínio(s) com status não informado não foram incluídos.`}catch(error){if(request!==serial)return;list.replaceChildren();status.textContent=error.message||'Não foi possível consultar a lista local de sites.'}finally{if(request===serial)button.disabled=false}}
 button.addEventListener('click',()=>void load());section.hidden=false;void load();return true;
}
