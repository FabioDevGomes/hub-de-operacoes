const KEY='hub:unreviewed-impressions:threshold', SEEN='hub:unreviewed-impressions:seen';
export function readThreshold(){try{const n=Number(localStorage.getItem(KEY));return Number.isSafeInteger(n)&&n>0?n:10}catch{return 10}}
export function saveThreshold(n){if(!Number.isSafeInteger(n)||n<1)return false;try{localStorage.setItem(KEY,String(n));document.dispatchEvent(new Event('hub:unreviewed-refresh'));return true}catch{return false}}
export function eligible(rows,observations,threshold){if(!Array.isArray(rows)||!Array.isArray(observations))return [];const reviewed=new Set(observations.filter(o=>Array.isArray(o.eventos)&&o.eventos.some(e=>e.tipo==='google_ads_search_terms_analysis'&&e.acao==='review_search_terms')).map(o=>String(o.campanha_id)));return rows.filter(r=>r.campaignInternalId&&r.campaignName&&Number.isSafeInteger(r.impressions)&&r.impressions>=threshold&&!reviewed.has(String(r.campaignInternalId)))}

export function mount(getData){
  let banner=null,currentId='',memorySeen=new Set();
  function readSeen(){try{const saved=JSON.parse(localStorage.getItem(SEEN)||'{}');return saved&&typeof saved==='object'&&!Array.isArray(saved)?saved:{}}catch{return {}}}
  function remember(id){memorySeen.add(id);try{const saved=readSeen();saved[id]=true;localStorage.setItem(SEEN,JSON.stringify(saved))}catch{}}
  function clear(){banner?.remove();banner=null;currentId=''}
  function refresh(){
    const data=getData();if(!data)return;
    const candidates=eligible(data.rows,data.observations,readThreshold());
    if(banner&&candidates.some(item=>String(item.campaignInternalId)===currentId))return;
    if(banner)clear();
    if(document.visibilityState==='hidden'||document.hasFocus?.()===false)return;
    const seen=readSeen(),item=candidates.find(value=>!seen[String(value.campaignInternalId)]&&!memorySeen.has(String(value.campaignInternalId)));if(!item)return;
    const id=String(item.campaignInternalId);
    banner=document.createElement('section');banner.setAttribute('role','status');banner.style.cssText='position:fixed;z-index:2147482998;top:18px;right:18px;width:min(410px,calc(100vw - 36px));padding:16px;border:1px solid #315579;border-left:4px solid #f0ae47;border-radius:14px;background:#102137;color:#eff6ff;box-shadow:0 16px 44px #0007;font:500 14px/1.45 system-ui';
    banner.innerHTML='<strong>Campanha com impressões sem análise</strong><p></p><div style="display:flex;justify-content:flex-end;gap:8px"><button data-open>Abrir Diário de campanha</button><button data-dismiss>Dispensar</button></div>';
    banner.querySelector('p').textContent=item.campaignName+' acumulou '+new Intl.NumberFormat('pt-BR').format(item.impressions)+' impressões e ainda não teve os termos de pesquisa avaliados.';
    banner.querySelectorAll('button').forEach(b=>b.style.cssText='padding:7px 11px;border:1px solid #315579;border-radius:9px;background:#142b43;color:#d8eaff;font:inherit;cursor:pointer');
    function close(open){clear();if(open)document.dispatchEvent(new CustomEvent('hub:open-campaign-diary',{detail:{...item,source:'api'}}));refresh()}
    banner.querySelector('[data-open]').onclick=()=>close(true);banner.querySelector('[data-dismiss]').onclick=()=>close(false);
    document.body.append(banner);currentId=id;remember(id);
    const other=document.querySelector('.hub-water-reminder:not([hidden]),.hub-campaign-impression-notification');if(other)banner.style.top=Math.min(other.getBoundingClientRect().bottom+12,Math.max(18,window.innerHeight-banner.offsetHeight-18))+'px';
  }
  document.addEventListener('hub:unreviewed-refresh',refresh);document.addEventListener('visibilitychange',refresh);window.addEventListener('focus',refresh);refresh();
}
