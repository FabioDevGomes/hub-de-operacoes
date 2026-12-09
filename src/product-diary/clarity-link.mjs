import {uniquePresellUrl} from './pagespeed.mjs?v=3';

export function clarityRecordingsLink(projectId,urls){
  const id=String(projectId||'').trim(),url=uniquePresellUrl(urls);
  if(!/^[a-z0-9]{1,64}$/i.test(id)||!url)return null;
  const link=new URL(`https://clarity.microsoft.com/projects/view/${id}/impressions`);
  link.searchParams.set('date','Last 30 days');
  link.searchParams.set('URL',`2;0;${url}`);
  return link.href;
}

export async function resolveClarityRecordingsLink(identity,{getUrls,fetchImpl=globalThis.fetch}={}){
  if(!identity||typeof getUrls!=='function')return null;
  const [urls,response]=await Promise.all([getUrls(identity),fetchImpl('/api/presell/clarity-settings',{method:'GET'})]);
  if(!response.ok)throw new Error('Não foi possível consultar a configuração do Clarity.');
  const settings=await response.json();
  return clarityRecordingsLink(settings?.projectId,urls);
}
