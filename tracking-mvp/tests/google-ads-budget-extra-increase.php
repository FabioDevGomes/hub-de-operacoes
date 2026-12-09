<?php
declare(strict_types=1);
require_once __DIR__ . '/../tools/google-ads-campaign-action-service.php';
foreach ([20=>120000000,50=>150000000] as $percentage=>$expected) {
    if (hub_google_ads_campaign_budget_target_micros('100000000','USD','increase',$percentage)!==$expected) throw new RuntimeException('Cálculo inválido.');
    try { hub_google_ads_campaign_budget_target_micros('100000000','USD','decrease',$percentage); throw new RuntimeException('Redução deveria ser rejeitada.'); }
    catch (HubGoogleAdsApiException $e) { if ($e->apiCode!=='invalid_payload') throw $e; }
}
echo "OK: aumentos de 20% e 50%; reduções rejeitadas.\n";
