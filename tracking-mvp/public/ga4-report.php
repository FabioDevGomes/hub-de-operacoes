<?php
declare(strict_types=1);
header('Content-Type: application/json; charset=utf-8');header('Cache-Control: no-store, private');
$publicRoot=realpath(__DIR__);$cursor=$publicRoot;$publicHtml=false;
while(is_string($cursor)&&$cursor!==dirname($cursor)){if(strtolower(basename($cursor))==='public_html'){$publicHtml=$cursor;break;}$cursor=dirname($cursor);}
$service=false;
if($publicRoot!==false&&$publicHtml!==false){$domainRoot=dirname($publicHtml);$domainName=basename($domainRoot);foreach([$domainRoot.'/private-tools',$domainRoot.'/domains/'.$domainName.'/private-tools'] as $candidate){$private=realpath($candidate);if($private===false||str_starts_with($private.DIRECTORY_SEPARATOR,rtrim($publicHtml,DIRECTORY_SEPARATOR).DIRECTORY_SEPARATOR))continue;$path=realpath($private.'/ga4-report-service.php');if($path!==false&&str_starts_with($path,$private.DIRECTORY_SEPARATOR)){$service=$path;break;}}}
if($service===false){http_response_code(404);echo json_encode(['ok'=>false,'error'=>'api_unavailable']);exit;}
require_once $service;hub_ga4_report_dispatch();
