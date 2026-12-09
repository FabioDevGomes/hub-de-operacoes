import { readInterval, saveInterval, readRecommendations, RECOMMENDATIONS_EVENT } from './google-ads-recommendations.mjs?v=2';

const LABELS = {
  DYNAMIC_IMAGE_EXTENSION_OPT_IN: ['Ativar imagens dinâmicas', 'Imagens'],
  KEYWORD: ['Adicionar palavras-chave', 'Palavras-chave'],
  KEYWORD_MATCH_TYPE: ['Alterar correspondência de palavras-chave', 'Palavras-chave'],
  USE_BROAD_MATCH_KEYWORD: ['Usar correspondência ampla', 'Palavras-chave'],
  RESPONSIVE_SEARCH_AD: ['Adicionar anúncio responsivo de pesquisa', 'Anúncios'],
  RESPONSIVE_SEARCH_AD_ASSET: ['Adicionar recursos ao anúncio responsivo', 'Anúncios'],
  RESPONSIVE_SEARCH_AD_IMPROVE_AD_STRENGTH: ['Melhorar qualidade do anúncio responsivo', 'Anúncios'],
  SITELINK_ASSET: ['Adicionar sitelinks', 'Recursos'],
  CALLOUT_ASSET: ['Adicionar frases de destaque', 'Recursos'],
  CALL_ASSET: ['Adicionar recursos de chamada', 'Recursos'],
  LEAD_FORM_ASSET: ['Adicionar formulário de leads', 'Recursos'],
  SEARCH_PARTNERS_OPT_IN: ['Incluir parceiros de pesquisa', 'Segmentação'],
  PERFORMANCE_MAX_OPT_IN: ['Criar campanha Performance Max', 'Campanhas'],
  RAISE_TARGET_CPA_PERFORMANCE_BID_TOO_LOW: ['Aumentar CPA desejado quando o lance limita o desempenho', 'Lances'],
};
function formatDate(value) {
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(time) : '—';
}
const SORT_KEY='hub.google-ads-recommendations:sort';
const columns=[['firstSeen','Primeira detecção'],['recommendation','Recomendação'],['category','Categoria'],['account','Conta / campanha'],['lastSeen','Última consulta'],['status','Situação']];
export function sortRecommendations(rows,key,direction){
  const value=(row)=>{const labels=LABELS[row.type]||[String(row.type||'').replaceAll('_',' '),'Outras'];if(key==='firstSeen'||key==='lastSeen'){const time=Date.parse(row[key]);return Number.isFinite(time)?time:null}if(key==='recommendation')return labels[0];if(key==='category')return labels[1];if(key==='account')return `${String(row.customerId||'').replace(/\D/g,'').slice(-4)} · ${row.campaignName||row.campaign||'Conta'}`;return row.active?'Aparece no Google':'Não aparece mais'};
  return [...rows].sort((a,b)=>{const x=value(a),y=value(b);if(x==null||y==null)return x==null?(y==null?0:1):-1;const cmp=typeof x==='number'?x-y:String(x).localeCompare(String(y),'pt-BR',{numeric:true,sensitivity:'base'});return direction==='desc'?-cmp:cmp});
}
export function mountRecommendations(root) {
  root.innerHTML = `<section class="card time-panel recommendations-panel"><div class="time-panel-head"><h2>Recomendações do Google Ads</h2></div><p class="water-reminder-settings-description">Consulta somente de leitura das recomendações disponíveis no Google Ads.</p><form class="recommendations-settings"><label class="water-reminder-settings-field">Frequência da consulta (minutos)<input name="minutes" class="time-select water-reminder-settings-select" type="number" min="1" max="10080" step="1" required></label><button class="btn primary" type="submit">Salvar</button></form><p data-message role="status" aria-live="polite"></p><p class="water-reminder-settings-description" data-state></p><div class="recommendations-table-wrap"><table class="time-table"><thead><tr><th>Primeira detecção</th><th>Recomendação</th><th>Categoria</th><th>Conta / campanha</th><th>Última consulta</th><th>Situação</th></tr></thead><tbody></tbody></table></div><p class="water-reminder-settings-description">Primeira detecção indica quando o Hub encontrou a recomendação pela primeira vez.</p></section>`;
  const form = root.querySelector('form'), input = form.elements.namedItem('minutes'), tbody = root.querySelector('tbody');
  let sort=null;try{const stored=JSON.parse(localStorage.getItem(SORT_KEY)||'null');if(columns.some(([key])=>key===stored?.key)&&['asc','desc'].includes(stored?.direction))sort=stored}catch{}
  const headers=root.querySelectorAll('thead th');headers.forEach((th,index)=>{const [key,label]=columns[index],button=document.createElement('button');button.type='button';button.className='recommendations-sort';button.textContent=label;button.addEventListener('click',()=>{sort={key,direction:sort?.key===key&&sort.direction==='asc'?'desc':'asc'};try{localStorage.setItem(SORT_KEY,JSON.stringify(sort))}catch{}render()});th.replaceChildren(button)});
  input.value = readInterval();
  const render = () => {
    const data = readRecommendations();
    headers.forEach((th,index)=>{const [key,label]=columns[index],active=sort?.key===key;th.setAttribute('aria-sort',active?(sort.direction==='asc'?'ascending':'descending'):'none');th.firstElementChild.textContent=label+(active?(sort.direction==='asc'?' ▲':' ▼'):'')});
    root.querySelector('[data-state]').textContent = data?.message || 'Aguardando a primeira consulta automática. O Hub precisa estar aberto com atualização automática ativa.';
    tbody.replaceChildren();
    const rows = (data?.rows || []).filter(row => row.active === true);
    if (!rows.length) { const tr = document.createElement('tr'), td = document.createElement('td'); td.colSpan = 6; td.textContent = data?.lastComplete ? 'Nenhuma recomendação disponível.' : 'Nenhuma recomendação carregada.'; tr.append(td); tbody.append(tr); return; }
    const ordered=sort?sortRecommendations(rows,sort.key,sort.direction):[...rows].sort((a,b) => Number(b.active)-Number(a.active) || String(b.lastSeen||'').localeCompare(String(a.lastSeen||'')));
    for (const row of ordered) {
      const labels = LABELS[row.type] || [row.type.replaceAll('_', ' '), 'Outras'];
      const accountId = String(row.customerId || '').replace(/\D/g, '');
      const accountSuffix = accountId.length === 10 ? accountId.slice(-4) : 'Conta não identificada';
      const values = [formatDate(row.firstSeen), labels[0], labels[1], `${accountSuffix} · ${row.campaignName || (row.campaign ? row.campaign : 'Conta')}`, formatDate(row.lastSeen), row.active ? 'Aparece no Google' : 'Não aparece mais'];
      const tr = document.createElement('tr');
      for (const value of values) { const td = document.createElement('td'); td.textContent = value; tr.append(td); }
      tbody.append(tr);
    }
  };
  form.addEventListener('submit', event => { event.preventDefault(); const ok = input.checkValidity() && saveInterval(input.valueAsNumber); root.querySelector('[data-message]').textContent = ok ? 'Frequência salva.' : 'Informe um valor entre 1 e 10.080 minutos.'; });
  document.addEventListener(RECOMMENDATIONS_EVENT, render);
  globalThis.addEventListener('storage', event => { if (event.key?.startsWith('hub.google-ads-recommendations:')) render(); });
  render();
}
