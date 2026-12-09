<?php
declare(strict_types=1);
// All Google Ads and authentication calls are in-memory fakes.
class HubGoogleAdsApiException extends RuntimeException { public function __construct(public string $apiCode, public int $httpStatus) { parent::__construct($apiCode); } }
$state = [];
function hub_google_ads_valid_customer_id($value): ?string { return is_string($value) && preg_match('/^\d{10}$/D', $value) ? $value : null; }
function hub_google_ads_campaign_actions_enabled(array $config): bool { return $config['enabled']; }
function hub_google_ads_campaign_manager_is_allowed(array $config, string $manager): bool { return $config['allowed']; }
function hub_google_ads_access_token($credentials): string { return 'synthetic'; }
function hub_google_ads_credentials(): array { return []; }
function hub_google_ads_campaign_customer_is_active_child(string $token, string $manager, string $customer): bool { return true; }
function hub_google_ads_campaign_action_read(string $token, ?string $manager, string $customer, string $campaign): array { global $state; return ['name'=>$state['campaign_name'], 'status'=>'ENABLED']; }
function hub_google_ads_search(string $customer, string $query, string $token, ?string $manager): array {
    global $state;
    if (str_contains($query, 'FROM geo_target_constant')) return [['geoTargetConstant'=>['id'=>'2840','status'=>'ENABLED','targetType'=>$state['geo_type']]]];
    if (str_contains($query, 'FROM campaign_criterion')) return $state['excluded'] ? [['campaignCriterion'=>['negative'=>true,'location'=>['geoTargetConstant'=>'geoTargetConstants/2840']]]] : [];
    throw new RuntimeException('Unexpected read');
}
function hub_google_ads_api_request(string $method, string $path, string $token, ?string $body, ?string $manager): array {
    global $state;
    $state['calls'][] = [$method,$path,json_decode((string)$body,true)];
    if (!$state['fail_verify']) $state['excluded'] = true;
    return ['results'=>[['resourceName'=>'customers/2345678901/campaignCriteria/1234~2840']]];
}
$source = file_get_contents(__DIR__.'/../tools/google-ads-campaign-action-service.php');
if (!preg_match('/function hub_google_ads_exclude_campaign_location\([\s\S]*?\n\}/', $source, $match)) throw new RuntimeException('Function missing');
eval($match[0]);
$payload=['campaign_id'=>'1234','campaign_name'=>'Campanha sintética','confirm'=>true,'customer_id'=>'2345678901','location_id'=>'2840','location_type'=>'country','manager_customer_id'=>'1234567890','operation'=>'exclude_campaign_location'];
$config=['enabled'=>true,'allowed'=>true];
function reset_fixture(): void { global $state; $state=['campaign_name'=>'Campanha sintética','geo_type'=>'Country','excluded'=>false,'fail_verify'=>false,'calls'=>[]]; }
function expect_error(callable $fn, string $code): void { try { $fn(); } catch (HubGoogleAdsApiException $e) { if ($e->apiCode === $code) return; throw $e; } throw new RuntimeException('Expected '.$code); }
reset_fixture();
$result=hub_google_ads_exclude_campaign_location($config,$payload);
if (($result['verified'] ?? false)!==true || ($result['changed'] ?? false)!==true || count($state['calls'])!==1) throw new RuntimeException('Mutation not verified');
$create=$state['calls'][0][2]['operations'][0]['create'] ?? [];
if (($create['campaign'] ?? '')!=='customers/2345678901/campaigns/1234' || ($create['negative'] ?? false)!==true || ($create['location']['geoTargetConstant'] ?? '')!=='geoTargetConstants/2840') throw new RuntimeException('Wrong mutation scope');
$result=hub_google_ads_exclude_campaign_location($config,$payload);
if (($result['changed'] ?? true)!==false || count($state['calls'])!==1) throw new RuntimeException('Repeated mutation');
foreach (['city'=>'City','region'=>'State','region:province'=>'Province'] as $scope=>$googleType) {
    reset_fixture(); $state['geo_type']=$googleType;
    $result=hub_google_ads_exclude_campaign_location($config,[...$payload,'location_type'=>str_starts_with($scope,'region')?'region':'city']);
    if (($result['verified'] ?? false)!==true || count($state['calls'])!==1) throw new RuntimeException('Location type failed: '.$scope);
}
reset_fixture(); $state['geo_type']='City'; expect_error(fn()=>hub_google_ads_exclude_campaign_location($config,$payload),'invalid_payload'); if ($state['calls']) throw new RuntimeException('Wrong type sent');
reset_fixture(); $state['campaign_name']='Outra campanha'; expect_error(fn()=>hub_google_ads_exclude_campaign_location($config,$payload),'campaign_status_changed'); if ($state['calls']) throw new RuntimeException('Wrong campaign sent');
reset_fixture(); expect_error(fn()=>hub_google_ads_exclude_campaign_location(['enabled'=>true,'allowed'=>false],$payload),'campaign_account_not_allowed'); if ($state['calls']) throw new RuntimeException('Unauthorized mutation');
reset_fixture(); $state['fail_verify']=true; expect_error(fn()=>hub_google_ads_exclude_campaign_location($config,$payload),'location_exclusion_unverified');
reset_fixture(); expect_error(fn()=>hub_google_ads_exclude_campaign_location($config,[...$payload,'confirm'=>false]),'invalid_payload'); if ($state['calls']) throw new RuntimeException('Unconfirmed mutation');
echo "OK: exclusão, idempotência, validação e confirmação com chamadas simuladas.\n";
