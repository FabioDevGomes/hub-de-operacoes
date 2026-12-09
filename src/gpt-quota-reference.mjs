const KEY='hub:gpt-weekly-quota-start:v1',DAY=86400000,WEEK=7*DAY;
export function parseBrazilianDateTime(date,time){const match=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(date||'')),clock=/^(\d{2}):(\d{2})$/.exec(String(time||''));if(!match||!clock)return NaN;const d=Number(match[1]),m=Number(match[2]),y=Number(match[3]),h=Number(clock[1]),min=Number(clock[2]);const value=new Date(y,m-1,d,h,min);return value.getFullYear()===y&&value.getMonth()===m-1&&value.getDate()===d&&value.getHours()===h&&value.getMinutes()===min?value.getTime():NaN}
export function quotaTarget(start,now=Date.now()){
  const began=Number(start);if(!Number.isFinite(began)||began<=0||!Number.isFinite(now)||now<began)return null;
  const elapsed=(now-began)%WEEK,day=Math.floor(elapsed/DAY),deadline=now-elapsed+(day+1)*DAY;
  return {deadline,remaining:Math.round((6-day)*100/7)};
}
export function mountQuotaReference(){
  const footer=document.querySelector('.sidebar-foot,.hub-sidebar-foot,.local,.localnote');if(!footer||footer.querySelector('[data-gpt-quota]'))return;
  const host=document.createElement('div');host.className='hub-gpt-quota';host.dataset.gptQuota='';
  host.innerHTML='<span data-quota-text></span><button type="button" data-quota-edit aria-label="Definir início da cota GPT" title="Definir início da cota GPT">⚙</button><dialog class="hub-gpt-quota-dialog"><form method="dialog"><h2>Início da cota GPT</h2><div class="hub-gpt-quota-fields"><label>Data <input type="text" inputmode="numeric" placeholder="DD/MM/AAAA" maxlength="10" required data-quota-date></label><label>Hora <input type="time" required data-quota-time></label></div><p>Referência calculada para sete dias; não consulta o consumo real.</p><p data-quota-error role="alert"></p><div class="hub-gpt-quota-actions"><button value="cancel" type="submit" formnovalidate>Cancelar</button><button value="save" type="submit">Salvar</button></div></form></dialog>';
  footer.prepend(host);const text=host.querySelector('[data-quota-text]'),dialog=host.querySelector('dialog'),date=host.querySelector('[data-quota-date]'),time=host.querySelector('[data-quota-time]'),error=host.querySelector('[data-quota-error]');
  const read=()=>{try{return Number(localStorage.getItem(KEY))||0}catch{return 0}};
  const render=()=>{const target=quotaTarget(read());text.textContent=target?`GPT · ${new Intl.DateTimeFormat('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}).format(new Date(target.deadline))} até ${target.remaining}%`:'GPT · definir início';};
  host.querySelector('[data-quota-edit]').addEventListener('click',()=>{const saved=read(),d=new Date(saved||Date.now()),pad=n=>String(n).padStart(2,'0');date.value=`${pad(d.getDate())}/${pad(d.getMonth()+1)}/${d.getFullYear()}`;time.value=`${pad(d.getHours())}:${pad(d.getMinutes())}`;error.textContent='';dialog.showModal()});
  dialog.querySelector('form').addEventListener('submit',event=>{if(event.submitter?.value!=='save')return;event.preventDefault();const value=parseBrazilianDateTime(date.value,time.value);if(!Number.isFinite(value)||value>Date.now()){error.textContent='Informe uma data e hora válidas que não estejam no futuro.';return}try{localStorage.setItem(KEY,String(value));dialog.close();render()}catch{error.textContent='Não foi possível salvar neste navegador.'}});
  window.addEventListener('storage',event=>{if(event.key===KEY)render()});setInterval(render,60000);render();
}
