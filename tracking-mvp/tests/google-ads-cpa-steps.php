<?php
declare(strict_types=1);
require_once __DIR__ . '/../tools/google-ads-campaign-action-service.php';

$payload = ['operation'=>'adjust_campaign_target_cpa','confirm'=>true,'manager_customer_id'=>'1111111111','customer_id'=>'2222222222',
    'campaign_id'=>'333','expected_target_cpa_micros'=>'27600000','commission_cents'=>'4600','commission_currency'=>'USD',
    'expected_commission_target_cents'=>'4600','expected_currency_code'=>'USD','direction'=>'increase','exchange_rate'=>1];
foreach ([['increase','6','campaign_writes_disabled'],['increase','8','campaign_writes_disabled'],['decrease','6','campaign_writes_disabled'],['decrease','8','invalid_payload'],['increase','3','invalid_payload']] as [$direction,$step,$expected]) {
    try {
        hub_google_ads_campaign_target_cpa_adjust([], [...$payload, 'direction'=>$direction, 'step_percentage_points'=>$step]);
        throw new RuntimeException('A requisição deveria ser bloqueada.');
    } catch (HubGoogleAdsApiException $error) {
        if ($error->getMessage() !== $expected) throw new RuntimeException("Resposta inesperada: {$error->getMessage()}");
    }
}
echo "Passos CPA validados sem chamadas à API.\n";
