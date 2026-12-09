(function(root){
const campaignActionInventoryCache=new WeakMap();
function buildCampaignActionInventory(database,OverviewDomain){
  if(!database||typeof database!=='object')return new Map();
  const campaignSource=Array.isArray(database.campanhas)?database.campanhas:[],
    captureSource=Array.isArray(database.google_ads_api_daily_captures)?database.google_ads_api_daily_captures:[],mccSource=database.mccs,
    cached=campaignActionInventoryCache.get(database);
  if(cached&&cached.campaignSource===campaignSource&&cached.captureSource===captureSource&&cached.mccSource===mccSource)return cached.inventory;
  const inventory=new Map(),
    campaigns=new Map(campaignSource.map(campaign=>[String(campaign.id),campaign])),
    captures=[...captureSource].filter(capture=>Number(capture?.captureSchemaVersion)>=2&&capture?.configuration?.complete===true&&Array.isArray(capture.configuration.campaigns)).sort((a,b)=>{
      const observationDelta=Date.parse(b.configuration?.generatedAtUtc||b.capturedAtUtc||'')-Date.parse(a.configuration?.generatedAtUtc||a.capturedAtUtc||'');
      return observationDelta||Date.parse(b.capturedAtUtc||'')-Date.parse(a.capturedAtUtc||'')
    });
  for(const capture of captures){
    const managerCustomerId=String(capture.managerCustomerId||'').replace(/\D/g,''),
      customerId=String(capture.customerId||'').replace(/\D/g,'');
    if(!/^\d{10}$/.test(managerCustomerId)||! /^\d{10}$/.test(customerId))continue;
    for(const config of capture.configuration.campaigns){
      const internalId=String(config.campaignInternalId||''),
        campaignId=String(config.campaignId||'');
      if(config.mappingStatus!=='mapped'||!internalId||!/^[1-9]\d{0,19}$/.test(campaignId))continue;
      const stored=campaigns.get(internalId);
      if(!stored||String(stored.conta_id||'').replace(/\D/g,'')!==customerId||String(stored.mcc_id||'').replace(/\D/g,'')!==managerCustomerId||inventory.has(internalId))continue;
      inventory.set(internalId,{
        mappingStatus:'mapped',
        managerCustomerId,
        customerId,
        campaignId,
        campaignName:String(config.campaignName||''),
        campaignStatus:String(config.campaignStatus||'').toUpperCase(),
        accountName:String(capture.accountName||''),
        managerName:OverviewDomain.mccNameForCampaign({mcc_id:stored.mcc_id},mccSource)||managerCustomerId,
        observedAt:capture.configuration.generatedAtUtc||capture.capturedAtUtc||'',
        captureCapturedAtUtc:String(capture.capturedAtUtc||'')
      })
    }
  }
  campaignActionInventoryCache.set(database,{campaignSource,captureSource,mccSource,inventory});
  return inventory
}
root.CampaignActionInventory=Object.freeze({build:buildCampaignActionInventory});
})(globalThis);
