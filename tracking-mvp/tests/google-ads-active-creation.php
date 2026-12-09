<?php
declare(strict_types=1);
require __DIR__ . '/google-ads-campaign-keyword-match.php';
$active=$payload;$active['initial_status']='ENABLED';
$validated=hub_google_ads_campaign_creation_validate_payload($active,false);
if(($validated[7]['initial_status']??null)!=='ENABLED')throw new RuntimeException('Status ativo não foi preservado.');
$ops=hub_google_ads_campaign_creation_operations($customer,$settings,[],$name,$url,$headlines,$descriptions,$promotion,'USD',true);
if(($ops[1]['campaignOperation']['create']['status']??null)!=='ENABLED')throw new RuntimeException('Campanha não foi criada ativa.');
$groups=array_values(array_filter($ops,static fn($op)=>isset($op['adGroupOperation']['create'])));
if(count($groups)!==1||$groups[0]['adGroupOperation']['create']['status']!=='ENABLED')throw new RuntimeException('Grupo não foi criado ativo.');
$old=hub_google_ads_campaign_creation_operations($customer,$settings,[],$name,$url,$headlines,$descriptions,$promotion,'USD');
if(($old[1]['campaignOperation']['create']['status']??null)!=='PAUSED')throw new RuntimeException('Compatibilidade com modo anterior alterada.');
$invalid=$active;$invalid['initial_status']='REMOVED';try{hub_google_ads_campaign_creation_validate_payload($invalid,false);throw new RuntimeException('Status inválido aceito.');}catch(HubGoogleAdsApiException $error){}
echo "PASS: criação ativa direta e compatibilidade anterior.\n";
