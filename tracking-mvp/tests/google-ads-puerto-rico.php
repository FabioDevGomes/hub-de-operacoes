<?php
declare(strict_types=1);

class HubGoogleAdsApiException extends RuntimeException {
    public function __construct(public string $apiCode, int $status) { parent::__construct($apiCode, $status); }
}
function hub_google_ads_campaign_creation_gaql_string(string $value): string { return "'" . $value . "'"; }
$responses = []; $queries = [];
function hub_google_ads_search(string $customerId, string $query, string $token, string $managerId): array {
    global $responses, $queries;
    $queries[] = $query;
    if (!$responses) throw new RuntimeException('Consulta inesperada.');
    return array_shift($responses);
}
$source = file_get_contents(__DIR__ . '/../tools/google-ads-campaign-action-service.php');
if (!preg_match('/function hub_google_ads_campaign_creation_resolve_countries\([\s\S]*?\n\}/', $source, $match)) throw new RuntimeException('Função ausente.');
eval($match[0]);
function geo(string $code, string $id, string $type, string $status = 'ENABLED'): array {
    return ['geoTargetConstant' => ['countryCode'=>$code, 'id'=>$id, 'targetType'=>$type, 'status'=>$status, 'name'=>$code]];
}
function expect_blocked(array $fixture): void {
    global $responses, $queries;
    $responses = [$fixture]; $queries = [];
    try { hub_google_ads_campaign_creation_resolve_countries('token','manager','customer',['PR']); }
    catch (HubGoogleAdsApiException $error) { if ($error->apiCode === 'campaign_country_not_targetable') return; throw $error; }
    throw new RuntimeException('Deveria bloquear destino incorreto ou ausente.');
}
$responses = [[geo('PR','2630','Region')]]; $queries = [];
$result = hub_google_ads_campaign_creation_resolve_countries('token','manager','customer',['PR']);
if (($result[0]['resource_name'] ?? '') !== 'geoTargetConstants/2630' || count($queries) !== 1 || !str_contains($queries[0], "target_type = 'Region'")) throw new RuntimeException('Porto Rico não foi reconhecido.');
foreach ([[], [geo('PR','2631','Region')], [geo('US','2840','Country')], [geo('PR','2630','Country')], [geo('PR','2630','Region','REMOVED')], [geo('PR','2630','Region'),geo('PR','2630','Region')]] as $bad) expect_blocked($bad);
$responses = [[geo('US','2840','Country')], [geo('PR','2630','Region')]]; $queries = [];
$result = hub_google_ads_campaign_creation_resolve_countries('token','manager','customer',['PR','US']);
if (array_column($result,'resource_name') !== ['geoTargetConstants/2630','geoTargetConstants/2840'] || count($queries) !== 2) throw new RuntimeException('Destinos mistos ou ordem incorretos.');
$responses = [[geo('US','2840','Country')]]; $queries = [];
$result = hub_google_ads_campaign_creation_resolve_countries('token','manager','customer',['US']);
if (($result[0]['resource_name'] ?? '') !== 'geoTargetConstants/2840' || count($queries) !== 1 || str_contains($queries[0], '2630')) throw new RuntimeException('Regra anterior foi alterada.');
echo "PASS: Porto Rico exato, falhas seguras e países existentes\n";
