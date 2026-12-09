const formatDate=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)?value.split('-').reverse().join('/'):String(value||'—');
const identity=c=>JSON.stringify([c?.campaignId,c?.accountId,c?.campaignName]);
const prefix=c=>'hub:fdp:analysis:v1:'+encodeURIComponent(identity(c));
export function mountResponse({root,storage,getCurrent,getManual}){
 const q=s=>root.querySelector(s),button=q('[data-fdp-response]'),status=q('[data-fdp-response-status]'),time=q('[data-fdp-response-time]');
 const requestKey=c=>'hub:fdp:campaign-request:v1:'+encodeURIComponent(identity(c));
 function render(c,manual){
  const basis=q('[data-fdp-basis]'),report=q('[data-fdp-report]'),context=q('[data-analysis-context]');basis.textContent='';report.hidden=true;context.hidden=false;time.textContent='';
  if(!c)return;
  let doc;try{doc=JSON.parse(storage.getItem(prefix(c)+':received')||'null')}catch{return}
  if(!doc||identity(doc)!==identity(c)||!Number.isFinite(Date.parse(doc.receivedAt)))return;
  time.textContent='Última Response: '+new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'}).format(new Date(doc.receivedAt))+' (Brasília).';
  if(manual?.at&&Date.parse(manual.at)>=Date.parse(doc.receivedAt))return;
  const r=doc.response;q('[data-analysis-attention]').textContent=r.ponto_de_atencao;q('[data-analysis-conclusion]').textContent=r.conclusao;
  q('[data-analysis-date]').textContent='Response FDP '+r.numero+' · período '+formatDate(doc.periodo.start)+' a '+formatDate(doc.periodo.end)+'.';context.hidden=true;basis.textContent='Base da conclusão: '+r.base;
  q('[data-fdp-report-text]').textContent=r.relatorio;report.hidden=false;
 }
 button.addEventListener('click',async()=>{
  const c=getCurrent();if(!c)return;const expected=identity(c);button.disabled=true;status.textContent='Consultando Response…';
  try{
   const record=JSON.parse(storage.getItem(requestKey(c))||'null'),id=record?.id;if(!/^[a-f0-9]{32}$/.test(id||''))throw Error('Nenhum Request preparado neste navegador.');
   const res=await fetch('/api/analysis-fdp/response',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({account:c.accountId,id})}),body=await res.json();if(!res.ok)throw Error(body.error||'Não foi possível consultar a Response.');
   if(identity(getCurrent())!==expected)return;
   const r=body.response,req=body.request;if(!r){status.textContent='Ainda não há Response para este Request.';return}
   if(identity(req?.dados)!==expected||identity(r.campanha)!==expected||r.id_request!==id||r.periodo?.start!==req.dados.start||r.periodo?.end!==req.dados.end)throw Error('Response não corresponde à campanha ou ao período.');
   if(r.situacao!=='concluida'){status.textContent='Response '+r.situacao+': '+String(r.resumo||'');return}
   if(!Number.isSafeInteger(r.numero)||r.numero<1||![r.ponto_de_atencao,r.conclusao,r.base,r.relatorio].every(x=>typeof x==='string'&&x.trim()))throw Error('Response incompleta.');
   const key=prefix(c)+':response:'+id+':'+r.numero,old=storage.getItem(key);let doc;
   if(old){doc=JSON.parse(old);if(JSON.stringify(doc.response)!==JSON.stringify(r))throw Error('Response existente tem conteúdo diferente.');}
   else {doc={campaignId:c.campaignId,accountId:c.accountId,campaignName:c.campaignName,periodo:r.periodo,response:r,receivedAt:new Date().toISOString()};storage.setItem(key,JSON.stringify(doc));}
   storage.setItem(prefix(c)+':received',JSON.stringify(doc));render(c,getManual());status.textContent='Response recebida para revisão.';
  }catch(e){if(identity(getCurrent())===expected)status.textContent=String(e?.message||'Response indisponível.')}finally{button.disabled=false}
 });
 return {render};
}
