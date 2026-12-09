// Never repeat an uncertain change or continue after an unrecorded change.
export async function executeCombinedAdjustments({snapshot, direction, budgetDirection = direction, cpaStep, budgetPercentage, cpaDomain, budgetDomain, actions, batchId = '', onVerified = () => {}, onStatus = () => {}, shouldContinue = () => true}) {
  const info=snapshot?.googleAdsCampaignAction||{}, id=snapshot?.storedCampaignId, result={cpa:'not_selected',budget:'not_selected',message:''};
  const fail=message=>({...result,message});
  if(!id||!['increase','decrease'].includes(direction)||!['increase','decrease'].includes(budgetDirection)||!/^\d{10}$/.test(String(info.managerCustomerId||''))||!/^\d{10}$/.test(String(info.customerId||''))||!/^[1-9]\d{0,19}$/.test(String(info.campaignId||''))||info.mappingStatus!=='mapped')return fail('Campanha sem vínculo confirmado.');
  const cpa=cpaStep?cpaDomain?.createPreview(snapshot.cpaAdjustment,direction,cpaStep):null;
  const budget=budgetPercentage?budgetDomain?.createPreview(snapshot.budgetAdjustment,budgetDirection,budgetPercentage):null;
  if((cpaStep&&(!cpa||typeof actions.adjustTargetCpa!=='function'||typeof actions.recordCpaAdjustmentInDiary!=='function'))||(budgetPercentage&&(!budget||typeof actions.adjustDailyBudget!=='function'||typeof actions.recordBudgetAdjustmentInDiary!=='function'))||(!cpaStep&&!budgetPercentage))return fail('Não foi possível validar os ajustes selecionados.');
  const requestId=()=>globalThis.crypto?.randomUUID?.()||`adjust-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const publish=(method,payload)=>{try{actions[method]?.(payload)}catch{}};
  const notify=()=>{try{onStatus({...result})}catch{}};
  if(cpa){
    result.cpa='pending';
    notify();
    const request=requestId(),signal={campaignId:id,requestId:request,...(batchId?{batchId}:{}),action:direction,stepPercentagePoints:cpaStep};
    publish('publishCampaignAnalysisPending',{...signal,startedAtUtc:new Date().toISOString()});
    try{
      const adjustment=snapshot.cpaAdjustment,answer=await actions.adjustTargetCpa({managerCustomerId:info.managerCustomerId,customerId:info.customerId,campaignId:info.campaignId,expectedTargetCpaMicros:String(adjustment.targetCpaMicros),expectedCurrencyCode:adjustment.currencyCode,commissionCents:cpa.commissionCents,commissionCurrency:cpa.commissionCurrency,commissionTargetCents:cpa.commissionTargetCents,exchangeRate:cpa.exchangeRate,direction,stepPercentagePoints:cpaStep});
      if(answer?.verified!==true||String(answer.targetCpaMicros)!==String(cpa.targetCpaMicros)||String(answer.previousTargetCpaMicros)!==String(cpa.currentTargetCpaMicros)||(cpaStep!==2&&Number(answer.stepPercentagePoints)!==cpaStep)||(answer.stepPercentagePoints!=null&&Number(answer.stepPercentagePoints)!==cpaStep))throw new Error('CPA não confirmado; confira no Google Ads antes de repetir.');
      result.cpa='verified';onVerified('cpa',answer);
      const hasTime=typeof answer.verifiedAtUtc==='string'&&Number.isFinite(Date.parse(answer.verifiedAtUtc)),verifiedAtUtc=hasTime?new Date(answer.verifiedAtUtc).toISOString():new Date().toISOString();
      const saved=await actions.recordCpaAdjustmentInDiary({campaignId:id,verifiedAtUtc,direction,previousTargetCpaMicros:answer.previousTargetCpaMicros,targetCpaMicros:answer.targetCpaMicros,commissionTargetCents:cpa.commissionTargetCents,currencyCode:adjustment.currencyCode,stepPercentagePoints:cpa.stepPercentagePoints,timeSource:hasTime?'google_ads_api':'hub_confirmation',requestId:request,...(batchId?{batchId}:{})});
      if(saved?.recorded!==true)throw new Error('CPA confirmado, mas não registrado no Diário.');
      result.cpa='recorded';
      notify();
      publish('publishCampaignAnalysisSettled',signal);
    }catch(e){if(result.cpa!=='verified')result.cpa='uncertain';publish('publishCampaignAnalysisFailure',{...signal,message:e?.message||'Não foi possível confirmar o CPA.'});return fail(e?.message||'Não foi possível confirmar o CPA.');}
  }
  if(budget&&!shouldContinue())return fail('A campanha foi alterada durante a operação; o orçamento não foi enviado.');
  if(budget){
    result.budget='pending';
    notify();
    const request=requestId(),signal={campaignId:id,requestId:request,...(batchId?{batchId}:{}),action:budgetDirection,percentage:budgetPercentage,kind:'budget'};
    publish('publishCampaignAnalysisPending',{...signal,startedAtUtc:new Date().toISOString()});
    try{
      const adjustment=snapshot.budgetAdjustment,answer=await actions.adjustDailyBudget({managerCustomerId:info.managerCustomerId,customerId:info.customerId,campaignId:info.campaignId,expectedBudgetAmountMicros:String(adjustment.budgetAmountMicros),expectedBudgetResource:String(adjustment.budgetResource),expectedCurrencyCode:adjustment.currencyCode,direction:budgetDirection,percentage:budgetPercentage});
      if(answer?.confirmationRequired===true){result.budget='changed';publish('publishCampaignAnalysisSettled',signal);return fail('O orçamento mudou no Google Ads; atualize e revise antes de tentar novamente.');}
      if(answer?.verified!==true||Number(answer.percentage??5)!==budgetPercentage||String(answer.previousBudgetAmountMicros)!==String(adjustment.budgetAmountMicros)||String(answer.budgetResource)!==String(adjustment.budgetResource)||String(answer.currencyCode||'').toUpperCase()!==String(adjustment.currencyCode||'').toUpperCase()||String(answer.budgetAmountMicros)!==String(budget.targetBudgetMicros))throw new Error('Orçamento não confirmado; confira no Google Ads antes de repetir.');
      result.budget='verified';onVerified('budget',answer);
      const verifiedAtUtc=typeof answer.verifiedAtUtc==='string'&&Number.isFinite(Date.parse(answer.verifiedAtUtc))?new Date(answer.verifiedAtUtc).toISOString():new Date().toISOString();
      const saved=await actions.recordBudgetAdjustmentInDiary({campaignId:id,verifiedAtUtc,direction:budgetDirection,previousBudgetAmountMicros:answer.previousBudgetAmountMicros,budgetAmountMicros:answer.budgetAmountMicros,currencyCode:adjustment.currencyCode,percentage:budgetPercentage,requestId:request,...(batchId?{batchId}:{})});
      if(saved?.recorded!==true)throw new Error('Orçamento confirmado, mas não registrado no Diário.');
      result.budget='recorded';
      notify();
      publish('publishCampaignAnalysisSettled',signal);
    }catch(e){if(result.budget!=='verified')result.budget='uncertain';publish('publishCampaignAnalysisFailure',{...signal,message:e?.message||'Não foi possível confirmar o orçamento.'});return fail(e?.message||'Não foi possível confirmar o orçamento.');}
  }
  return result;
}

// Counts are per campaign, not per CPA/budget operation. In-flight results remain uncertain.
export function summarizeCombinedBatch(outcomes, processed) {
  const counts={processed:Number.isSafeInteger(processed)&&processed>=0?processed:0,success:0,warning:0,failed:0,uncertain:0,not_run:0,confirmation_required:0,changed:0};
  for(const outcome of outcomes.values()){
    const cpa=outcome?.cpa,budget=outcome?.budget;
    if(cpa==='uncertain'||budget==='uncertain'||cpa==='pending'||budget==='pending')counts.uncertain++;
    else if(cpa==='not_selected'&&budget==='not_selected'&&String(outcome?.message||'').startsWith('Não enviada:'))counts.not_run++;
    else if(cpa==='recorded'&&budget==='recorded')counts.success++;
    else if(cpa==='changed'||budget==='changed')counts.changed++;
    else if(['recorded','verified'].includes(cpa)||['recorded','verified'].includes(budget))counts.warning++;
    else counts.failed++;
  }
  return counts;
}

export async function executeCombinedBatch({items, selection, cpaDomain, budgetDomain, actions, batchId, shouldContinue = () => true, onProgress = () => {}}) {
  const outcomes=new Map(),list=Array.isArray(items)?items:[],ids=list.map(item=>String(item.row?.campaignId||''));
  if(ids.some(id=>!id)||new Set(ids).size!==ids.length)throw new Error('A seleção contém campanhas duplicadas ou sem identidade.');
  let processed=0,stop=false;
  for(const item of list){
    if(stop||!shouldContinue()){stop=true;outcomes.set(item.row,{cpa:'not_selected',budget:'not_selected',message:'Não enviada: o lote foi interrompido.'});continue}
    onProgress({item,outcome:{cpa:'pending',budget:'not_selected',message:''},processed});
    const outcome=await executeCombinedAdjustments({snapshot:{storedCampaignId:item.row.campaignId,googleAdsCampaignAction:item.row.googleAdsCampaignAction,cpaAdjustment:item.cpa.input,budgetAdjustment:item.budget.input},direction:selection.cpa.direction,budgetDirection:selection.budget.direction,cpaStep:selection.cpa.percentage,budgetPercentage:selection.budget.percentage,cpaDomain,budgetDomain,actions,batchId,shouldContinue,onStatus:outcome=>onProgress({item,outcome,processed})});
    outcomes.set(item.row,outcome);processed++;onProgress({item,outcome,processed});
    if(outcome.message)stop=true;
  }
  return {outcomes,processed,stopped:stop};
}
