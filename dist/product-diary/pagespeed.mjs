const API='https://www.googleapis.com/pagespeedonline/v5/runPagespeed';
const PREFIX='hub:product-diary:pagespeed:v1:';
const API_KEY='hub:pagespeed:api-key:v1';

export function latestPageSpeed(campaignId,url,storage=globalThis.localStorage){
  if(!campaignId||!uniquePresellUrl([url]))return null;
  const records=[];
  for(const device of ['mobile','desktop'])try{
    const key=PREFIX+encodeURIComponent(campaignId)+':'+encodeURIComponent(url)+':'+device;
    const value=JSON.parse(storage?.getItem(key)||'null'),score=value?.result?.score;
    if(value?.url===url&&value?.device===device&&Number.isInteger(score)&&score>=0&&score<=100&&Number.isFinite(Date.parse(value.savedAt)))records.push(value);
  }catch{}
  return records.sort((a,b)=>Date.parse(b.savedAt)-Date.parse(a.savedAt))[0]||null;
}

export function uniquePresellUrl(values){
  const urls=[...new Set((Array.isArray(values)?values:[]).map(value=>{try{const u=new URL(String(value));return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&u.pathname==='/'&&!u.search&&!u.hash&&u.hostname.includes('.')?u.href:''}catch{return ''}}).filter(Boolean))];
  return urls.length===1?urls[0]:null;
}

export function parsePageSpeed(data){
  const report=data?.lighthouseResult,score=report?.categories?.performance?.score;
  if(typeof score!=='number'||!Number.isFinite(score)||score<0||score>1)throw new Error('O Google não retornou uma nota de desempenho válida.');
  const audits=report.audits||{},value=key=>typeof audits[key]?.displayValue==='string'?audits[key].displayValue:'Indisponível';
  const issues=Object.values(audits).filter(a=>a&&typeof a.title==='string'&&a.scoreDisplayMode==='numeric'&&typeof a.score==='number'&&a.score<0.9&&typeof a.details?.overallSavingsMs==='number'&&a.details.overallSavingsMs>0).sort((a,b)=>b.details.overallSavingsMs-a.details.overallSavingsMs).slice(0,3).map(a=>String(a.title).slice(0,180));
  return{score:Math.round(score*100),lcp:value('largest-contentful-paint'),ttfb:value('server-response-time'),cls:value('cumulative-layout-shift'),issues};
}

export async function runPageSpeed(url,strategy,{fetchImpl=globalThis.fetch,signal,apiKey=''}={}){
  if(!uniquePresellUrl([url])||!['mobile','desktop'].includes(strategy))throw new Error('Pré-sell ou dispositivo inválido.');
  const testUrl=new URL(url);testUrl.searchParams.set('hub_test','1');const target=new URL(API);target.searchParams.set('url',testUrl.href);target.searchParams.set('strategy',strategy);target.searchParams.set('category','performance');target.searchParams.set('locale','pt_BR');if(apiKey)target.searchParams.set('key',apiKey);
  const response=await fetchImpl(target.href,{method:'GET',credentials:'omit',signal});
  if(!response.ok){
    if(response.status===429)throw new Error('O limite de consultas do PageSpeed foi atingido. Tente mais tarde ou configure uma chave da API.');
    let reason='';try{const body=await response.json();reason=String(body?.error?.details?.find(item=>item?.reason)?.reason||body?.error?.errors?.[0]?.reason||'')}catch{}
    if(reason==='API_KEY_INVALID'||reason==='keyInvalid')throw new Error('O Google informou que a chave do PageSpeed é inválida. Confira ou substitua a chave salva.');
    if(reason==='API_KEY_SERVICE_BLOCKED'||reason==='SERVICE_DISABLED'||reason==='accessNotConfigured')throw new Error('O Google não autorizou esta chave para o PageSpeed. Confira se a API está ativada e se a chave permite seu uso.');
    throw new Error(`Não foi possível consultar o PageSpeed (HTTP ${response.status}). O erro pode envolver a chave, as configurações da API ou a página analisada.`);
  }
  return parsePageSpeed(await response.json());
}

export function mountPageSpeed({root,getCurrent,getUrls,storage=globalThis.localStorage,fetchImpl=globalThis.fetch,onResult=()=>{}}){
  const doc=root.ownerDocument,dialog=doc.createElement('dialog');dialog.className='product-pagespeed-dialog';dialog.setAttribute('aria-labelledby','productPageSpeedTitle');
  dialog.innerHTML='<div class="product-pagespeed-head"><div><small>DIÁRIO DA CAMPANHA · PAGESPEED</small><h2 id="productPageSpeedTitle">Velocidade da pré-sell</h2></div><button type="button" class="btn" data-close>Fechar</button></div><p data-url></p><div class="product-pagespeed-devices"><button type="button" class="btn" data-device="mobile">Celular</button><button type="button" class="btn" data-device="desktop">Computador</button></div><p class="product-pagespeed-status" role="status" aria-live="polite"></p><div class="product-pagespeed-results" hidden><div><span>Desempenho</span><strong data-score></strong><small data-quality></small></div><div><span>Conteúdo principal</span><strong data-lcp></strong><small>Tempo até aparecer</small></div><div><span>Resposta inicial</span><strong data-ttfb></strong><small>Resposta do servidor</small></div><div><span>Estabilidade visual</span><strong data-cls></strong><small>Variação de posição</small></div></div><section class="product-pagespeed-issues" hidden><h3>Pontos de atenção</h3><ul></ul></section><p class="product-pagespeed-footnote">Simulação de carregamento; não representa o comportamento de cada visitante.</p><div class="product-pagespeed-actions"><button type="button" class="btn primary" data-run>Executar análise</button></div>';
  const config=doc.createElement('details');config.className='product-pagespeed-config';config.innerHTML='<summary>Configurar chave da API (opcional)</summary><p>A mesma chave é usada em todas as campanhas neste navegador e enviada ao Google nas consultas.</p><label>Chave do PageSpeed <input type="password" autocomplete="off" data-key></label><button type="button" class="btn" data-save-key>Salvar chave</button><span role="status" data-key-status></span>';dialog.append(config);
  root.append(dialog);const find=s=>dialog.querySelector(s),status=find('.product-pagespeed-status'),results=find('.product-pagespeed-results'),issues=find('.product-pagespeed-issues'),run=find('[data-run]'),memory=new Map();let current=null,device='mobile',busy=false,controller=null;
  function key(){return PREFIX+encodeURIComponent(current.campaignId)+':'+encodeURIComponent(current.url)+':'+device}
  function saved(){try{const data=memory.get(key())||JSON.parse(storage?.getItem(key())||'null');return data?.url===current.url&&data?.device===device&&Number.isFinite(data?.result?.score)?data:null}catch{return memory.get(key())||null}}
  function render(){if(!current)return;find('[data-url]').textContent='Pré-sell: '+current.url;for(const button of dialog.querySelectorAll('[data-device]')){const active=button.dataset.device===device;button.setAttribute('aria-pressed',String(active));button.classList.toggle('is-active',active);button.disabled=busy}const data=saved();results.hidden=!data;issues.hidden=!data?.result?.issues?.length;run.disabled=busy;run.textContent=data?'Atualizar análise':'Executar análise';if(!busy)status.textContent=data?'Última análise: '+new Date(data.savedAt).toLocaleString('pt-BR'):'Nenhuma análise salva para este dispositivo.';if(!data)return;const x=data.result;find('[data-score]').textContent=String(x.score)+'/100';find('[data-quality]').textContent=x.score>=90?'Bom':x.score>=50?'Precisa melhorar':'Ruim';for(const metric of ['lcp','ttfb','cls'])find('[data-'+metric+']').textContent=x[metric]||'Indisponível';const list=issues.querySelector('ul');list.replaceChildren();for(const title of x.issues||[]){const li=doc.createElement('li');li.textContent=title;list.append(li)}}
  find('[data-close]').addEventListener('click',()=>dialog.close());dialog.addEventListener('close',()=>{controller?.abort()});
  function showKeyStatus(){const input=find('[data-key]'),message=find('[data-key-status]');try{const configured=Boolean(String(storage?.getItem(API_KEY)||'').trim());input.placeholder=configured?'Chave já configurada':'Informe a chave';message.textContent=configured?'Chave salva para todas as campanhas neste navegador.':'Nenhuma chave salva neste navegador.'}catch{message.textContent='Não foi possível verificar a chave neste navegador.'}}
  find('[data-save-key]').addEventListener('click',()=>{const input=find('[data-key]'),value=input.value.trim(),message=find('[data-key-status]');if(!value){message.textContent='Informe uma chave para salvar ou substituir a atual.';return}try{storage.setItem(API_KEY,value);input.value='';showKeyStatus()}catch{message.textContent='Não foi possível salvar a chave neste navegador.'}});
  for(const button of dialog.querySelectorAll('[data-device]'))button.addEventListener('click',()=>{if(!busy){device=button.dataset.device;render()}});
  run.addEventListener('click',async()=>{if(busy||!current)return;if(String(getCurrent()?.storedCampaignId||'')!==current.campaignId){status.textContent='A campanha mudou. Feche e abra a análise novamente.';return}busy=true;controller=new AbortController();render();status.textContent='Analisando a pré-sell no Google PageSpeed…';try{let apiKey='';try{apiKey=storage?.getItem(API_KEY)||''}catch{}const result=await runPageSpeed(current.url,device,{fetchImpl,signal:controller.signal,apiKey});const data={url:current.url,device,savedAt:new Date().toISOString(),result};memory.set(key(),data);let persisted=true;try{storage?.setItem(key(),JSON.stringify(data));if(storage?.getItem(key())==null)throw new Error('indisponível')}catch{persisted=false}busy=false;render();onResult({campaignId:current.campaignId,...data});if(!persisted)status.textContent='Análise concluída, mas não foi possível salvá-la neste navegador.'}catch(error){busy=false;if(error?.name!=='AbortError'){render();status.textContent=error?.message||'Não foi possível consultar o PageSpeed.'}}finally{controller=null}});
  return{async open(){const snapshot=getCurrent();if(dialog.open)return;current=null;results.hidden=true;issues.hidden=true;find('[data-url]').textContent='';showKeyStatus();dialog.showModal();run.disabled=true;if(!snapshot?.storedCampaignId||!snapshot?.presellIdentity){status.textContent='Campanha ou pré-sell sem identificação segura.';return}status.textContent='Identificando a pré-sell…';try{const url=uniquePresellUrl(await getUrls(snapshot.presellIdentity));if(!url)throw new Error('Não foi possível identificar uma única pré-sell para esta campanha.');if(!dialog.open||String(getCurrent()?.storedCampaignId||'')!==String(snapshot.storedCampaignId))return;current={campaignId:String(snapshot.storedCampaignId),url};device='mobile';render()}catch(error){status.textContent=error.message||'Não foi possível identificar a pré-sell.'}},dispose(){controller?.abort();dialog.remove()}};
}
