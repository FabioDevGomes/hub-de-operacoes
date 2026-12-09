import {prepararPrevia} from './google-ads-batch-reconciliation-preview.mjs';
import {capturarReconciliacao,aplicarReconciliacao} from './google-ads-batch-reconciliation-commit.mjs';
export function renderPreviaReconciliacao({document,container,store,destinationId,readCurrent,storage,locks,confirmApply,onApplied}) {
 const destination=store?.batches?.find(b=>b.id===destinationId),delivery=destination?.formSnapshot?.__hub_campaign_delivery_source?.deliveryId;
 if(!delivery)return null;
 const candidates=store.batches.filter(b=>b.id!==destinationId && b.formSnapshot?.__hub_campaign_delivery_source?.deliveryId===delivery);
 if(!candidates.length)return null;
 const section=document.createElement('section');section.className='google-ads-campaign-result-account';
 const heading=document.createElement('h4');heading.textContent='Prévia de associação de lote';section.append(heading);
 const help=document.createElement('p');help.textContent='A prévia não altera dados. A associação exige conferência e confirmação separadas.';section.append(help);
 const select=document.createElement('select');select.setAttribute('aria-label','Lote de origem para a prévia');
 for(const b of candidates){const o=document.createElement('option');o.value=b.id;o.textContent=(b.campaigns||[]).map(c=>c.campaignName).join(', ')||b.id;select.append(o)}section.append(select);
 const button=document.createElement('button');button.type='button';button.className='btn';button.textContent='Conferir prévia';section.append(button);
 const result=document.createElement('div');result.setAttribute('role','status');section.append(result);
 button.addEventListener('click',()=>{result.replaceChildren();try{const current=readCurrent();const currentDestination=current.batches.find(b=>b.id===destinationId);if(currentDestination?.formSnapshot?.__hub_campaign_delivery_source?.deliveryId!==delivery)throw Error('A entrega mudou; reabra o lote.');const options={sourceId:select.value,destinationId,deliveryId:delivery,now:new Date().toISOString()};const capture=storage?capturarReconciliacao({storage,options}):null;const p=capture?.result ?? prepararPrevia(current,options);
 const summary=document.createElement('p');summary.textContent='Lote de origem preservado no histórico; '+p.campaigns.length+' campanhas no lote de destino. Conferências individuais preservadas: '+p.imageManualVerifications.length+'. Confirmações do conjunto anterior serão mantidas no histórico e revistas para o conjunto novo.';result.append(summary);
 for(const c of p.campaigns){const line=document.createElement('p');line.textContent=c.campaignName+' · Conta '+c.customerId+' · ID '+c.campaignId+' · status salvo '+c.status;result.append(line)}
 const warning=document.createElement('p');warning.textContent='Antes de aplicar: verificar dados atuais no Google Ads, referências externas e ausência de abas antigas. Esta prévia não aplica alterações.';result.append(warning);
 if(capture && typeof locks?.request==='function' && typeof confirmApply==='function' && typeof onApplied==='function') {
 const label=document.createElement('label');const checkbox=document.createElement('input');checkbox.type='checkbox';label.append(checkbox,' Confirme que as outras abas do Hub estão fechadas e não há operações em andamento.');result.append(label);
 const apply=document.createElement('button');apply.type='button';apply.className='btn';apply.textContent='Associar lotes';apply.disabled=true;result.append(apply);
 checkbox.addEventListener('input',event=>event.stopPropagation()); checkbox.addEventListener('change',event=>{event.stopPropagation();apply.disabled=!checkbox.checked});
 apply.addEventListener('click',async()=>{if(!checkbox.checked)return;if(!await confirmApply())return;apply.disabled=true;try{const names=[destinationId,capture.options.sourceId].sort().map(id=>'hub-google-ads-cpa-expansion:'+id);await aplicarReconciliacao({storage,preview:capture,lock:fn=>locks.request(names[0],()=>locks.request(names[1],fn)),confirmWindow:async()=>checkbox.checked});onApplied()}catch(e){const line=document.createElement('p');line.textContent='Associação não concluída: '+String(e?.message||e);result.append(line);apply.disabled=false}});
 }
 }catch(e){const msg=document.createElement('p');msg.textContent='Prévia indisponível: '+String(e?.message||e);result.append(msg)}});
 container.append(section);return section;
}
