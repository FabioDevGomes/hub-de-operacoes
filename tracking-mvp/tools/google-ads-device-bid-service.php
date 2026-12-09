<?php
declare(strict_types=1);

function hub_google_ads_device_bid_operation(array $config, array $payload): array
{
    $op = $payload['operation'] ?? '';
    $expected = $op === 'read_device_bid' ? ['campaign_id','campaign_name','customer_id','device','manager_customer_id','operation'] : ['campaign_id','campaign_name','confirm','customer_id','device','expected_multiplier','expected_target_cpa_micros','manager_customer_id','new_percent','operation'];
    $keys = array_keys($payload); sort($keys, SORT_STRING); sort($expected, SORT_STRING);
    if ($keys !== $expected || !in_array($op, ['read_device_bid','adjust_device_bid'], true)) throw new HubGoogleAdsApiException('invalid_payload', 400);
    $manager = hub_google_ads_valid_customer_id($payload['manager_customer_id']); $customer = hub_google_ads_valid_customer_id($payload['customer_id']);
    $campaign = $payload['campaign_id']; $name = $payload['campaign_name']; $device = $payload['device'];
    if (!$manager || !$customer || !is_string($campaign) || preg_match('/^[1-9][0-9]{0,19}$/D', $campaign) !== 1 || !is_string($name) || trim($name) !== $name || $name === '' || strlen($name) > 255 || !in_array($device, ['MOBILE','DESKTOP','TABLET'], true)) throw new HubGoogleAdsApiException('invalid_payload', 400);
    if ($op === 'adjust_device_bid' && (($payload['confirm'] ?? null) !== true || !is_int($payload['new_percent']) || ($payload['new_percent'] !== -100 && ($payload['new_percent'] < -90 || $payload['new_percent'] > 900)) || !is_numeric($payload['expected_multiplier']) || !is_string($payload['expected_target_cpa_micros']))) throw new HubGoogleAdsApiException('invalid_payload', 400);
    if (!hub_google_ads_campaign_actions_enabled($config) || !hub_google_ads_campaign_manager_is_allowed($config, $manager)) throw new HubGoogleAdsApiException('campaign_account_not_allowed', 403);
    $token = hub_google_ads_access_token(hub_google_ads_credentials());
    if (!hub_google_ads_campaign_customer_is_active_child($token, $manager, $customer)) throw new HubGoogleAdsApiException('campaign_account_not_allowed', 403);
    $read = static function () use ($token,$manager,$customer,$campaign,$name,$device): array {
        $info = hub_google_ads_campaign_target_cpa_read($token,$manager,$customer,$campaign);
        if ($info['name'] !== $name || !in_array($info['status'], ['ENABLED','PAUSED'], true) || $info['channel_type'] !== 'SEARCH') throw new HubGoogleAdsApiException('campaign_status_changed', 409);
        if (!in_array($info['strategy_type'], ['TARGET_CPA','MAXIMIZE_CONVERSIONS'], true) || $info['strategy_resource'] !== '' || !is_numeric($info['target_cpa_micros']) || (int)$info['target_cpa_micros'] <= 0) throw new HubGoogleAdsApiException('campaign_target_cpa_strategy_unsupported', 409);
        $query = 'SELECT campaign_criterion.resource_name, campaign_criterion.device.type, campaign_criterion.bid_modifier, campaign_criterion.status FROM campaign_criterion WHERE campaign.id = '.$campaign." AND campaign_criterion.type = DEVICE AND campaign_criterion.status != 'REMOVED' LIMIT 20";
        $rows = hub_google_ads_search($customer,$query,$token,$manager); $match = [];
        foreach ($rows as $row) { $item = $row['campaignCriterion'] ?? []; if (($item['device']['type'] ?? '') === $device) $match[] = $item; }
        if (count($match) === 0) throw new HubGoogleAdsApiException('device_bid_criterion_missing',409);
        if (count($match) !== 1) throw new HubGoogleAdsApiException('device_bid_criterion_ambiguous',409);
        // The optional multiplier, when unset, inherits the neutral campaign default.
        // Explicit zero is preserved: it blocks the device and is not a neutral default.
        $multiplier = array_key_exists('bidModifier', $match[0]) ? $match[0]['bidModifier'] : 1.0;
        if (!is_numeric($multiplier) || !is_finite((float)$multiplier) || (float)$multiplier < 0 || (float)$multiplier > 10) throw new HubGoogleAdsApiException('device_bid_multiplier_missing',409);
        if (!is_string($match[0]['resourceName'] ?? null) || !str_starts_with($match[0]['resourceName'],'customers/'.$customer.'/campaignCriteria/'.$campaign.'~')) throw new HubGoogleAdsApiException('device_bid_identity_invalid',409);
        $groups = hub_google_ads_search($customer,'SELECT ad_group_bid_modifier.resource_name, ad_group_bid_modifier.device.type, ad_group_bid_modifier.bid_modifier, ad_group_bid_modifier.bid_modifier_source FROM ad_group_bid_modifier WHERE campaign.id = '.$campaign." AND ad_group_bid_modifier.device.type = '".$device."' LIMIT 10001",$token,$manager);
        $conflict = count($groups) > 10000;
        $groupAdjustments = [];
        foreach ($groups as $group) {
            $modifier = $group['adGroupBidModifier'] ?? [];
            $source = $modifier['bidModifierSource'] ?? '';
            $unset = in_array($source, ['', 'UNSPECIFIED'], true) && !array_key_exists('bidModifier', $modifier);
            if (($modifier['device']['type'] ?? '') !== $device || ($source !== 'CAMPAIGN' && !$unset)) {
                $conflict = true;
                $groupMultiplier = $modifier['bidModifier'] ?? null;
                if (($modifier['device']['type'] ?? '') === $device && $source === 'AD_GROUP' && is_numeric($groupMultiplier) && is_finite((float)$groupMultiplier) && (float)$groupMultiplier >= 0 && (float)$groupMultiplier <= 10) {
                    $groupAdjustments[] = (float)$groupMultiplier;
                }
            }
        }
        return ['resource'=>$match[0]['resourceName'],'multiplier'=>(float)$multiplier,'target_cpa_micros'=>$info['target_cpa_micros'],'currency_code'=>$info['currency_code'],'can_adjust'=>!$conflict,'group_multipliers'=>array_values(array_unique($groupAdjustments, SORT_REGULAR))];
    };
    $before = $read();
    if ($op === 'adjust_device_bid') {
        if (!$before['can_adjust']) throw new HubGoogleAdsApiException('device_bid_group_override',409);
        if (abs($before['multiplier'] - (float)$payload['expected_multiplier']) > 0.000001 || $before['target_cpa_micros'] !== $payload['expected_target_cpa_micros']) throw new HubGoogleAdsApiException('device_bid_changed',409);
        $multiplier = 1 + $payload['new_percent'] / 100;
        $response = hub_google_ads_api_request('POST','customers/'.$customer.'/campaignCriteria:mutate',$token,json_encode(['operations'=>[['update'=>['resourceName'=>$before['resource'],'bidModifier'=>$multiplier],'updateMask'=>'bid_modifier']]],JSON_UNESCAPED_SLASHES),$manager);
        if (count($response['results'] ?? []) !== 1 || ($response['results'][0]['resourceName'] ?? '') !== $before['resource']) throw new HubGoogleAdsApiException('device_bid_unverified',502);
        try { $after = $read(); } catch (Throwable $error) { throw new HubGoogleAdsApiException('device_bid_unverified',502); }
        if (!$after['can_adjust'] || abs($after['multiplier']-$multiplier)>0.000001) throw new HubGoogleAdsApiException('device_bid_unverified',502);
    } else $after = $before;
    return ['ok'=>true,'operation'=>$op,'verified'=>true,'customer_id'=>$customer,'campaign_id'=>$campaign,'device'=>$device,'previous_multiplier'=>$before['multiplier'],'multiplier'=>$after['multiplier'],'target_cpa_micros'=>$after['target_cpa_micros'],'currency_code'=>$after['currency_code'],'can_adjust'=>$after['can_adjust'],'group_multipliers'=>$after['group_multipliers'],'verified_at_utc'=>gmdate('Y-m-d\TH:i:s\Z')];
}
