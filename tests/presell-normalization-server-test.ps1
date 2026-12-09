$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '..\scripts\presell-exchange-files.ps1')
. (Join-Path $PSScriptRoot '..\scripts\presell-normalization-files.ps1')
function Get-CanonicalExistingPath([string]$Path){return [IO.Path]::GetFullPath($Path)}
function Test-PathWithinDirectory([string]$Path,[string]$Directory){$p=[IO.Path]::GetFullPath($Path).TrimEnd('\');$d=[IO.Path]::GetFullPath($Directory).TrimEnd('\');return $p -ieq $d -or $p.StartsWith($d+'\',[StringComparison]::OrdinalIgnoreCase)}
$root=Join-Path ([IO.Path]::GetTempPath()) ('hub-norm-test-'+[guid]::NewGuid().ToString('N'))
try {
 [IO.Directory]::CreateDirectory($root)|Out-Null
 $png=[Convert]::FromBase64String('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=');$original=Join-Path $root 'original.png';[IO.File]::WriteAllBytes($original,$png);$hash=(Get-FileHash -LiteralPath $original -Algorithm SHA256).Hash.ToLowerInvariant()
 $image=@{path=$original;identity=$hash};$snapshot=@{schemaVersion=1;purpose='normalize_image';deliveryId='delivery-test';product='Teste';devices=@('mobile');images=@{desktop=$image;mobile=$image};framing=@{desktopX=50;desktopY=50;desktopZoom=100;mobileX=50;mobileY=50;mobileZoom=121};instructions=@('Preserve o produto')}
 $snapshot.framing.mobileX=-101;$rejected=$false;try{Save-PresellNormalizationRequest $snapshot $root | Out-Null}catch{$rejected=$true};if(-not $rejected){throw 'Horizontal abaixo de -100 deve ser recusado.'};$snapshot.framing.mobileX=-100
 $snapshot.framing.mobileZoom=301;$rejected=$false;try{Save-PresellNormalizationRequest $snapshot $root | Out-Null}catch{$rejected=$true};if(-not $rejected){throw 'Zoom acima de 300% deve ser recusado.'}
 $snapshot.framing.mobileZoom=300;$first=Save-PresellNormalizationRequest $snapshot $root;$second=Save-PresellNormalizationRequest $snapshot $root;if($first.exchangeId -eq $second.exchangeId){throw 'Request duplicado.'}

 & (Join-Path $PSScriptRoot '..\scripts\presell-normalization-response.ps1') -RequestPath $first.fdpRequestPath -MobileImage $original -ResponseNumber 1 | Out-Null
 $responseDir=Join-Path (Split-Path -Parent $first.fdpRequestPath) 'resposta-01'
 $response=Get-Content -LiteralPath (Join-Path $responseDir 'response.json') -Raw -Encoding UTF8
 try {& (Join-Path $PSScriptRoot '..\scripts\presell-normalization-response.ps1') -RequestPath $first.fdpRequestPath -MobileImage $original -ResponseNumber 1 | Out-Null;throw 'Sobrescrita foi aceita.'} catch {if($_.Exception.Message -notmatch 'preservada'){throw}}
 $result=Read-PresellNormalizationResponse $root 'delivery-test' $first.exchangeId
 if($result.images.Count -ne 1 -or $result.images[0].device -ne 'mobile' -or $result.images[0].identity -ne $hash){throw 'Resposta móvel inválida.'}
 $response=$response.Replace('imagem-mobile.png','../original.png');[IO.File]::WriteAllText((Join-Path $responseDir 'response.json'),$response)
 try {Read-PresellNormalizationResponse $root 'delivery-test' $first.exchangeId;throw 'Caminho indevido aceito.'} catch {if($_.Exception.Message -notmatch 'inválida'){throw}}
 $bothSnapshot=$snapshot.Clone();$bothSnapshot.devices=@('desktop','mobile');$both=Save-PresellNormalizationRequest $bothSnapshot $root
 & (Join-Path $PSScriptRoot '..\scripts\presell-normalization-response.ps1') -RequestPath $both.fdpRequestPath -DesktopImage $original -MobileImage $original -ResponseNumber 1 | Out-Null
 $bothResult=Read-PresellNormalizationResponse $root 'delivery-test' $both.exchangeId 1
 if($bothResult.images.Count -ne 2 -or @($bothResult.images | Where-Object {$_.device -eq 'desktop'}).Count -ne 1 -or @($bothResult.images | Where-Object {$_.device -eq 'mobile'}).Count -ne 1){throw 'Resposta com ambos os dispositivos inválida.'}
 try {Read-PresellNormalizationResponse $root 'delivery-test' $both.exchangeId 2;throw 'Resposta inexistente aceita.'} catch {if($_.Exception.Message -notmatch 'não há Response'){throw}}
 Write-Output 'PASS: Request imutável, Response móvel e rejeição de caminho fora da resposta.'
} finally {if((Split-Path -Leaf $root) -match '^hub-norm-test-[0-9a-f]{32}$' -and (Test-Path -LiteralPath $root)){Remove-Item -LiteralPath $root -Recurse -Force}}
