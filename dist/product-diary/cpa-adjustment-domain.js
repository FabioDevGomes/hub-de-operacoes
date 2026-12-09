(function(global){
  const MICROS_PER_UNIT=1_000_000;
  const MICROS_PER_CENT=10_000;
  const DEFAULT_STEP_PERCENT=2;
  const SUPPORTED_STEP_PERCENTAGES=Object.freeze([2,4,6,8]);
  function safeInteger(value){const number=Number(value);return Number.isSafeInteger(number)&&number>=0?number:null}
  function roundedConversion(cents,rate,multiply){
    const match=String(rate).match(/^(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i);if(!match)return null;
    const fraction=match[2]||'',exponent=Number(match[3]||0)-fraction.length;
    if(!Number.isSafeInteger(exponent)||Math.abs(exponent)>30)return null;
    let numerator=BigInt(match[1]+fraction),denominator=1n;
    if(exponent>=0)numerator*=10n**BigInt(exponent);else denominator=10n**BigInt(-exponent);
    const top=BigInt(cents)*(multiply?numerator:denominator),bottom=multiply?denominator:numerator;
    if(bottom<=0n)return null;const rounded=(top*2n+bottom)/(bottom*2n);
    return rounded<=BigInt(Number.MAX_SAFE_INTEGER)?Number(rounded):null;
  }
  function commissionInTargetCents(commissionCents,commissionCurrency,targetCurrency,exchangeRate){
    if(!Number.isSafeInteger(commissionCents)||commissionCents<=0)return null;
    if(commissionCurrency===targetCurrency)return{cents:commissionCents,rate:1};
    if(!((commissionCurrency==='USD'&&targetCurrency==='BRL')||(commissionCurrency==='BRL'&&targetCurrency==='USD')))return null;
    const rate=Number(exchangeRate);
    if(!Number.isFinite(rate)||rate<=0||rate>100)return null;
    const cents=roundedConversion(commissionCents,rate,commissionCurrency==='USD');
    return cents>0?{cents,rate}:null;
  }
  function currentPercentage(input){
    const currentMicros=safeInteger(input?.targetCpaMicros),commissionCents=safeInteger(input?.commissionCents);
    const currency=String(input?.currencyCode||'').toUpperCase(),commissionCurrency=String(input?.commissionCurrency||'').toUpperCase();
    if(currentMicros==null||currentMicros<=0||!/^([A-Z]{3})$/.test(currency)||!/^([A-Z]{3})$/.test(commissionCurrency))return null;
    const commission=commissionInTargetCents(commissionCents,commissionCurrency,currency,input?.exchangeRate);
    return commission&&commission.cents>0?currentMicros/(commission.cents*MICROS_PER_CENT)*100:null;
  }
  function createPreview(input,direction,stepPercentagePoints=DEFAULT_STEP_PERCENT){
    const currentMicros=safeInteger(input?.targetCpaMicros),commissionCents=safeInteger(input?.commissionCents);
    const currency=String(input?.currencyCode||'').toUpperCase(),commissionCurrency=String(input?.commissionCurrency||'').toUpperCase();
    if(currentMicros==null||currentMicros<=0||!/^([A-Z]{3})$/.test(currency)||!/^([A-Z]{3})$/.test(commissionCurrency)||!['increase','decrease'].includes(direction)||!SUPPORTED_STEP_PERCENTAGES.includes(stepPercentagePoints)||(direction==='decrease'&&stepPercentagePoints===8))return null;
    const commission=commissionInTargetCents(commissionCents,commissionCurrency,currency,input?.exchangeRate);
    if(!commission)return null;
    const deltaCents=Math.round(commission.cents*stepPercentagePoints/100);
    if(deltaCents<1)return null;
    const deltaMicros=deltaCents*MICROS_PER_CENT,targetMicros=currentMicros+(direction==='increase'?deltaMicros:-deltaMicros);
    if(!Number.isSafeInteger(targetMicros)||targetMicros<=0)return null;
    const payoutMicros=commission.cents*MICROS_PER_CENT;
    return{
      direction,
      currentTargetCpaMicros:currentMicros,
      targetCpaMicros:targetMicros,
      deltaCpaMicros:deltaMicros,
      commissionCents,
      commissionCurrency,
      commissionTargetCents:commission.cents,
      currencyCode:currency,
      exchangeRate:commission.rate,
      stepPercentagePoints,
      currentTargetCpa:currentMicros/MICROS_PER_UNIT,
      targetCpa:targetMicros/MICROS_PER_UNIT,
      deltaCpa:deltaMicros/MICROS_PER_UNIT,
      commissionTarget:commission.cents/100,
      currentPercentage:currentMicros/payoutMicros*100,
      targetPercentage:targetMicros/payoutMicros*100,
    };
  }
  function currencyAmount(value,currency){
    const code=String(currency||'').toUpperCase();
    if(!/^[A-Z]{3}$/.test(code)||!Number.isFinite(Number(value)))return'—';
    try{return new Intl.NumberFormat('pt-BR',{style:'currency',currency:code}).format(Number(value))}catch{return`${code} ${Number(value).toFixed(2)}`}
  }
  global.ProductDiaryCpaAdjustmentDomain=Object.freeze({createPreview,currentPercentage,currencyAmount,defaultStepPercentagePoints:DEFAULT_STEP_PERCENT,supportedStepPercentages:SUPPORTED_STEP_PERCENTAGES});
})(typeof window==='object'?window:globalThis);
