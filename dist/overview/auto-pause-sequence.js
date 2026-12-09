(function(global){
  async function run(snapshot, api){
    const checked=async result=>{if(await result===false)throw new Error('Avaliação de pausa não concluída.');};
    if(api.negativeEnabled())await checked(api.runNegative());
    if(api.productEnabled()){
      const latestId=api.latestCaptureId(snapshot),baselineId=api.readProductBaseline();
      if(latestId&&!baselineId)api.recordProductBaseline(latestId,snapshot);
      else if(latestId&&(latestId!==baselineId||api.manualProductReevaluation())){
        const result=api.evaluateProduct(snapshot);
        await checked(api.runRule(result.candidates,{rule:'product_performance',snapshotId:latestId,blockedProducts:result.blockedProducts}));
      }
    }
    if(api.referenceEnabled()){
      const result=api.evaluateReference(snapshot);
      await checked(api.runRule(result.candidates,{rule:'reference_competitor',snapshotId:result.latestSnapshotId,blockedProducts:result.blockedProducts,pausedProducts:result.pausedProducts}));
    }
    if(api.ageEnabled()){
      const result=api.evaluateAge(snapshot);
      await checked(api.runRule(result.candidates,{rule:'campaign_age'}));
    }
    if(api.zeroEnabled()){
      const result=api.evaluateZero(snapshot);
      await checked(api.runRule(result.candidates,{rule:'campaign_zero_impressions'}));
    }
    if(api.clicksEnabled()){
      const result=api.evaluateClicks(snapshot);
      await checked(api.runRule(result.candidates,{rule:'clicks_without_sale'}));
    }
  }
  global.OverviewAutoPauseSequence=Object.freeze({run});
})(typeof window==='object'?window:globalThis);
