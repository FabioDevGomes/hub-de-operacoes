$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '..\scripts\analytics-settings.ps1')
Import-Module (Join-Path $PSScriptRoot '..\presell-engine\modules\Presell.Analytics.psm1') -Force
$root=Join-Path ([IO.Path]::GetTempPath()) ('hub-ga4-test-'+[guid]::NewGuid().ToString('N'))
[IO.Directory]::CreateDirectory($root)|Out-Null
try {
  $initial=Read-AnalyticsSettings $root;if($initial.enabled -or $initial.measurementId -ne ''){throw 'Estado inicial incorreto.'}
  $saved=Save-AnalyticsSettings $root ([pscustomobject]@{enabled=$true;measurementId='G-TEST12345'})
  if(-not $saved.enabled -or $saved.measurementId -ne 'G-TEST12345'){throw 'Gravação não preservada.'}
  $html='<html><head></head><body></body></html>'
  $tagged=Set-PresellAnalyticsTag -Html $html -Enabled $true -MeasurementId $saved.measurementId
  if($tagged -notmatch 'data-hub-ga4-id="G-TEST12345"' -or $tagged -notmatch 'hub_test'){throw 'Tag não encontrada ou sem proteção de teste.'}
  if((Set-PresellAnalyticsTag -Html $tagged -Enabled $true -MeasurementId $saved.measurementId) -cne $tagged){throw 'Tag duplicada.'}
  if((Get-PresellAnalyticsSafeScanText $tagged) -match 'gtag'){throw 'Tag validada não foi excluída da varredura.'}
  foreach($bad in @('bad','G-<script>','')){$rejected=$false;try{$null=Save-AnalyticsSettings $root ([pscustomobject]@{enabled=$true;measurementId=$bad})}catch{$rejected=$true};if(-not $rejected){throw 'ID inválido aceito.'}}
  if((Read-AnalyticsSettings $root).measurementId -ne 'G-TEST12345'){throw 'Falha alterou dados salvos.'}
  $rejected=$false;try{$null=Set-PresellAnalyticsTag -Html '<html><head><script>gtag("config")</script></head></html>' -Enabled $true -MeasurementId $saved.measurementId}catch{$rejected=$true};if(-not $rejected){throw 'Tag desconhecida aceita.'}
  Write-Output 'Configuração e tag GA4: verificações passaram.'
}finally{if((Split-Path -Leaf $root) -match '^hub-ga4-test-[a-f0-9]{32}$'){Remove-Item -LiteralPath $root -Recurse -Force}}
