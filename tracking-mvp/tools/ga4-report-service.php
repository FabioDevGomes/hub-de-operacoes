<?php
declare(strict_types=1);
require_once __DIR__ . '/google-ads-readonly-service.php';
require_once __DIR__ . '/tracking-clicks-report-service.php';

function hub_ga4_report_dispatch(): never {
  header('Content-Type: application/json; charset=utf-8'); header('Cache-Control: no-store, private');
  $send=static function(int $status,array $body): never {http_response_code($status);echo json_encode($body,JSON_UNESCAPED_SLASHES);exit;};
  try {$config=hub_google_ads_load_tracking_config();$auth=hub_google_ads_authorize($config);}catch(Throwable $e){$send(503,['ok'=>false,'error'=>'api_not_configured']);}
  if(is_string($auth['origin']??null)){header('Access-Control-Allow-Origin: '.$auth['origin']);header('Vary: Origin');header('Access-Control-Allow-Methods: POST, OPTIONS');header('Access-Control-Allow-Headers: Authorization, Content-Type');}
  if($auth['status']===204){http_response_code(204);exit;}
  if($auth['status']!==200)$send($auth['status'],['ok'=>false,'error'=>$auth['error']]);
  if(($_SERVER['QUERY_STRING']??'')!==''||strtolower(trim(explode(';',(string)($_SERVER['CONTENT_TYPE']??''))[0]))!=='application/json')$send(400,['ok'=>false,'error'=>'invalid_payload']);
  $raw=file_get_contents('php://input',false,null,0,2049);$p=is_string($raw)&&strlen($raw)<=2048?json_decode($raw,true):null;
  if(!is_array($p)||array_diff(array_keys($p),['hostname','start_date','end_date'])||count($p)!==3)$send(400,['ok'=>false,'error'=>'invalid_payload']);
  $host=strtolower(trim((string)($p['hostname']??'')));$property=(string)($config['ga4_property_id']??'');
  if(!preg_match('/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/D',$host)||!preg_match('/^[1-9][0-9]{0,19}$/D',$property))$send(400,['ok'=>false,'error'=>'invalid_configuration']);
  try {
    $dates=tracking_clicks_normalize_dates($p['start_date']??null,$p['end_date']??null);
    $pdo=tracking_clicks_connect_db($config);$q=$pdo->prepare('SELECT COUNT(*) FROM tracking_allowed_domains WHERE page_host = :host');$q->execute([':host'=>$host]);if((int)$q->fetchColumn()!==1)$send(403,['ok'=>false,'error'=>'domain_not_registered']);
    $credentials=hub_google_ads_credentials();$now=time();$header=hub_google_ads_base64url(json_encode(['alg'=>'RS256','typ'=>'JWT']));$claims=hub_google_ads_base64url(json_encode(['iss'=>$credentials['client_email'],'scope'=>'https://www.googleapis.com/auth/analytics.readonly','aud'=>HUB_GOOGLE_ADS_TOKEN_URL,'iat'=>$now,'exp'=>$now+3600],JSON_UNESCAPED_SLASHES));$unsigned=$header.'.'.$claims;
    if(!openssl_sign($unsigned,$signature,$credentials['private_key'],OPENSSL_ALGO_SHA256))throw new RuntimeException('auth');
    $tokenResult=hub_google_ads_http(HUB_GOOGLE_ADS_TOKEN_URL,'POST',['Content-Type: application/x-www-form-urlencoded'],http_build_query(['grant_type'=>'urn:ietf:params:oauth:grant-type:jwt-bearer','assertion'=>$unsigned.'.'.hub_google_ads_base64url($signature)]));$token=json_decode($tokenResult['body'],true)['access_token']??null;if($tokenResult['status']!==200||!is_string($token))throw new RuntimeException('auth');
    $filter=['filter'=>['fieldName'=>'hostName','stringFilter'=>['matchType'=>'EXACT','value'=>$host,'caseSensitive'=>false]]];$base=['dateRanges'=>[['startDate'=>$dates['start_date'],'endDate'=>$dates['end_date']]],'dimensionFilter'=>$filter];
    $payload=['requests'=>[$base+['dimensions'=>[['name'=>'hostName']],'metrics'=>[['name'=>'sessions'],['name'=>'engagedSessions'],['name'=>'screenPageViews']]],$base+['dimensions'=>[['name'=>'deviceCategory']],'metrics'=>[['name'=>'sessions']]]]];
    $upstream=hub_google_ads_http('https://analyticsdata.googleapis.com/v1beta/properties/'.$property.':batchRunReports','POST',['Authorization: Bearer '.$token,'Content-Type: application/json'],json_encode($payload,JSON_UNESCAPED_SLASHES));
    if($upstream['status']===403)$send(403,['ok'=>false,'error'=>'ga4_access_denied']);if($upstream['status']===429)$send(429,['ok'=>false,'error'=>'ga4_quota']);
    $result=json_decode($upstream['body'],true);if($upstream['status']!==200||!is_array($result)||!is_array($result['reports']??null))throw new RuntimeException('upstream');
    $send(200,['ok'=>true,'reports'=>$result['reports']]);
  } catch(InvalidArgumentException $e){$send(400,['ok'=>false,'error'=>'invalid_date_range']);}catch(Throwable $e){$send(503,['ok'=>false,'error'=>'ga4_unavailable']);}
}
