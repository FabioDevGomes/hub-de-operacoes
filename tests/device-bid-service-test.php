<?php
declare(strict_types=1);
class HubGoogleAdsApiException extends Exception { public function __construct(public string $apiCode, public int $httpStatus) { parent::__construct($apiCode); } }
function hub_google_ads_valid_customer_id($value) { return preg_match('/^\d{10}$/', (string)$value) ? $value : null; }
function hub_google_ads_campaign_actions_enabled($config) { return true; }
function hub_google_ads_campaign_manager_is_allowed($config,$id) { return true; }
function hub_google_ads_access_token($credentials) { return 'fake'; }
function hub_google_ads_credentials() { return []; }
function hub_google_ads_campaign_customer_is_active_child($token,$manager,$customer) { return true; }
function hub_google_ads_campaign_target_cpa_read($token,$manager,$customer,$campaign) { return ['name'=>'Campanha','status'=>'ENABLED','channel_type'=>'SEARCH','strategy_type'=>'TARGET_CPA','strategy_resource'=>'','target_cpa_micros'=>'60000000','currency_code'=>'USD']; }
function hub_google_ads_search($customer,$query,$token,$manager) { if (str_contains($query,'ad_group_bid_modifier')) {if(($GLOBALS['group_source']??'')==='')return []; $g=['device'=>['type'=>$GLOBALS['group_device']??'MOBILE'],'bidModifierSource'=>$GLOBALS['group_source']];if(array_key_exists('group_multiplier',$GLOBALS))$g['bidModifier']=$GLOBALS['group_multiplier'];return [['adGroupBidModifier'=>$g]];} $item=['device'=>['type'=>'MOBILE'],'resourceName'=>'customers/2345678901/campaignCriteria/1~30001','bidModifier'=>$GLOBALS['multiplier']];$mode=$GLOBALS['mode']??'';if($mode==='missing')return [];if($mode==='no_multiplier')unset($item['bidModifier']);if($mode==='bad_resource')$item['resourceName']='customers/9999999999/campaignCriteria/1~30001';if($mode==='duplicate')return [['campaignCriterion'=>$item],['campaignCriterion'=>$item]];return [['campaignCriterion'=>$item]]; }
function hub_google_ads_api_request($method,$path,$token,$body,$manager) { $payload=json_decode($body,true);$GLOBALS['mutations']++;$GLOBALS['multiplier']=$payload['operations'][0]['update']['bidModifier'];return ['results'=>[['resourceName'=>'customers/2345678901/campaignCriteria/1~30001']]]; }
require __DIR__.'/../tracking-mvp/tools/google-ads-device-bid-service.php';
$GLOBALS['multiplier']=1.0;$GLOBALS['mutations']=0;
$base=['operation'=>'read_device_bid','manager_customer_id'=>'1234567890','customer_id'=>'2345678901','campaign_id'=>'1','campaign_name'=>'Campanha','device'=>'MOBILE'];
$read=hub_google_ads_device_bid_operation([],$base);if($read['multiplier']!==1.0)throw new Exception('read');
$write=array_merge($base,['operation'=>'adjust_device_bid','confirm'=>true,'expected_multiplier'=>1.0,'expected_target_cpa_micros'=>'60000000','new_percent'=>-50]);
$result=hub_google_ads_device_bid_operation([],$write);if($result['multiplier']!==0.5||$GLOBALS['mutations']!==1)throw new Exception('write');
try {hub_google_ads_device_bid_operation([],$write);throw new Exception('expected conflict');} catch (HubGoogleAdsApiException $e) {if($e->apiCode!=='device_bid_changed')throw $e;}
if($GLOBALS['mutations']!==1)throw new Exception('conflict wrote');
$blocked=array_merge($write,['expected_multiplier'=>.5,'new_percent'=>-100]);$result=hub_google_ads_device_bid_operation([],$blocked);if($result['multiplier']!==0.0||$GLOBALS['mutations']!==2)throw new Exception('opt out');
try {hub_google_ads_device_bid_operation([],array_merge($write,['expected_multiplier'=>0,'new_percent'=>-95]));throw new Exception('invalid accepted');} catch (HubGoogleAdsApiException $e) {if($e->apiCode!=='invalid_payload')throw $e;}
if($GLOBALS['mutations']!==2)throw new Exception('invalid wrote');
foreach (['missing'=>'device_bid_criterion_missing','bad_resource'=>'device_bid_identity_invalid','duplicate'=>'device_bid_criterion_ambiguous'] as $mode=>$code) {$GLOBALS['mode']=$mode;try{hub_google_ads_device_bid_operation([],$base);throw new Exception('diagnostic missing');}catch(HubGoogleAdsApiException $e){if($e->apiCode!==$code)throw $e;}}
$GLOBALS['mode']='no_multiplier';$neutral=hub_google_ads_device_bid_operation([],$base);if($neutral['multiplier']!==1.0)throw new Exception('unset multiplier must be neutral');
$GLOBALS['mode']='';$zero=hub_google_ads_device_bid_operation([],$base);if($zero['multiplier']!==0.0)throw new Exception('explicit zero must remain blocked');
$GLOBALS['group_source']='CAMPAIGN';hub_google_ads_device_bid_operation([],$base);
$GLOBALS['group_multiplier']=1.05;
foreach (['AD_GROUP','UNKNOWN'] as $source){$GLOBALS['group_source']=$source;$conflict=hub_google_ads_device_bid_operation([],$base);if($conflict['can_adjust']!==false||$conflict['multiplier']!==0.0)throw new Exception('conflict must allow campaign read');if($source==='AD_GROUP'&&$conflict['group_multipliers']!==[1.05])throw new Exception('group multiplier missing');try{hub_google_ads_device_bid_operation([],array_merge($write,['expected_multiplier'=>0]));throw new Exception('group override accepted');}catch(HubGoogleAdsApiException $e){if($e->apiCode!=='device_bid_group_override')throw $e;}}
unset($GLOBALS['group_multiplier']);
$GLOBALS['group_source']='UNSPECIFIED';hub_google_ads_device_bid_operation([],$base);
$GLOBALS['group_multiplier']=0;if(hub_google_ads_device_bid_operation([],$base)['can_adjust']!==false)throw new Exception('unspecified explicit zero accepted');unset($GLOBALS['group_multiplier']);
$GLOBALS['group_source']='CAMPAIGN';$GLOBALS['group_device']='DESKTOP';if(hub_google_ads_device_bid_operation([],$base)['can_adjust']!==false)throw new Exception('mismatched device accepted');
if($GLOBALS['mutations']!==2)throw new Exception('diagnostic wrote');
echo "device bid service ok\n";
