export function mountGuruMediaVpnView({root,getOffer,save,onSaved=()=>{}}) {
  const section=root.ownerDocument.createElement('div');
  section.className='trends-product-age guru-vpn-choice';
  section.innerHTML='<span>Precisa de VPN?</span><div role="group" aria-label="Precisa de VPN?"><button type="button" class="trends-country-action" data-vpn="true">Sim</button><button type="button" class="trends-country-action" data-vpn="false">Não</button></div><small role="status" aria-live="polite"></small>';
  root.querySelector('.trends-analysis-meta').append(section);
  const buttons=[...section.querySelectorAll('[data-vpn]')],message=section.querySelector('small');
  let busy=false;
  function render(){const selected=getOffer()?.vpnRequired===true;for(const button of buttons){const active=(button.dataset.vpn==='true')===selected;button.classList.toggle('selected',active);button.setAttribute('aria-pressed',String(active));button.disabled=busy}}
  async function choose(required){const offer=getOffer();if(!offer||busy||required===(offer.vpnRequired===true))return;const id=String(offer.offerId);busy=true;message.textContent='Salvando…';render();try{const saved=await save(id,required);onSaved(saved);if(String(getOffer()?.offerId)===id)message.textContent='Salvo.'}catch{if(String(getOffer()?.offerId)===id)message.textContent='Não foi possível salvar. Tente novamente.'}finally{busy=false;render()}}
  for(const button of buttons)button.addEventListener('click',()=>void choose(button.dataset.vpn==='true'));
  return {load(){message.textContent='';render()}};
}
