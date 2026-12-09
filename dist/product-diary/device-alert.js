(function(global){
  'use strict';
  const KEY='hub:device-spend-alert:settings:v1',defaults={enabled:true,clicks:10,percent:50};
  function readSettings(storage=global.localStorage){
    try{const s=JSON.parse(storage.getItem(KEY)||'null');return {enabled:s?.enabled!==false,clicks:Number.isSafeInteger(s?.clicks)&&s.clicks>0&&s.clicks<=100000?s.clicks:defaults.clicks,percent:Number.isFinite(s?.percent)&&s.percent>0&&s.percent<=10000?s.percent:defaults.percent}}catch{return {...defaults}}
  }
  function qualifies(row,commission,currency,settings){
    return settings.enabled&&typeof commission?.value==='number'&&Number.isFinite(commission.value)&&commission.value>0&&/^[A-Z]{3}$/.test(String(currency||''))&&commission.currency===currency&&Number.isSafeInteger(row?.clicks)&&row.clicks>=settings.clicks&&Number.isFinite(row.cost)&&row.cost>=0&&Number.isFinite(row.conversions)&&row.conversions===0&&row.cost/1e6>=commission.value*settings.percent/100;
  }
  function mountSettings(root,storage,onChange){
    if(!root)return;
    const s=readSettings(storage);
    root.innerHTML=`<details class="device-alert-settings"><summary>⚙ Configurar destaque</summary><form data-device-alert-form><label><input type="checkbox" name="enabled" ${s.enabled?'checked':''}> Destacar em vermelho</label><label>Cliques mínimos <input name="clicks" type="number" min="1" max="100000" step="1" required value="${s.clicks}"></label><label>Gasto mínimo (% da comissão) <input name="percent" type="number" min="0.01" max="10000" step="0.01" required value="${s.percent}"></label><button type="submit">Salvar</button><span role="status" data-device-alert-status></span><small>Sem conversões do Google Ads; comissão e gasto devem estar na mesma moeda. Usa o período exibido.</small></form></details>`;
    const form=root.querySelector('[data-device-alert-form]');
    form.addEventListener('submit',event=>{
      event.preventDefault();const data=new FormData(form),clicks=Number(data.get('clicks')),percent=Number(data.get('percent')),status=root.querySelector('[data-device-alert-status]');
      if(!Number.isSafeInteger(clicks)||clicks<1||clicks>100000||!Number.isFinite(percent)||percent<=0||percent>10000){status.textContent='Informe limites válidos.';return}
      try{storage.setItem(KEY,JSON.stringify({enabled:data.has('enabled'),clicks,percent}));status.textContent='Configurações salvas.';onChange?.()}catch{status.textContent='Não foi possível salvar as configurações.'}
    });
  }
  global.HubDeviceAlert=Object.freeze({readSettings,qualifies,mountSettings});
})(globalThis);
