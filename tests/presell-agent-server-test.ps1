$ErrorActionPreference='Stop'
$project=Split-Path -Parent $PSScriptRoot
$testRoot=Join-Path ([IO.Path]::GetTempPath()) ('hub-agent-server-test-'+[Guid]::NewGuid().ToString('N'))
$process=$null
try {
    $source=Join-Path $testRoot 'produto\base'
    [IO.Directory]::CreateDirectory($source) | Out-Null
    [IO.File]::WriteAllText((Join-Path $source 'index.html'),'<html><head></head><body><a data-track-gurumedia href="https://example.com/?sub1=a">Oferta</a></body></html>')
    $probe=[Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback,0); $probe.Start(); $port=([Net.IPEndPoint]$probe.LocalEndpoint).Port; $probe.Stop()
    $server=Join-Path $project 'scripts\serve-panel.ps1'
    $argsLine='-NoProfile -ExecutionPolicy Bypass -File "{0}" -Port {1} -ProductsRoot "{2}"' -f $server,$port,$testRoot
    $process=Start-Process -FilePath powershell.exe -ArgumentList $argsLine -WorkingDirectory $project -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $testRoot 'server-out.txt') -RedirectStandardError (Join-Path $testRoot 'server-error.txt')
    $origin="http://127.0.0.1:$port"
    $ready=$false; $lastError=''
    for($i=0;$i -lt 50;$i++) { try { $health=Invoke-RestMethod -Uri "$origin/api/presell/health" -TimeoutSec 1 -Proxy $null; if($health.presellApi) { $ready=$true; break } } catch { $lastError=$_.Exception.Message }; $process.Refresh(); if($process.HasExited){break}; Start-Sleep -Milliseconds 200 }
    if(-not $ready) { $errorText=Get-Content -LiteralPath (Join-Path $testRoot 'server-error.txt') -Raw -ErrorAction SilentlyContinue; $outputText=Get-Content -LiteralPath (Join-Path $testRoot 'server-out.txt') -Raw -ErrorAction SilentlyContinue; throw "Servidor de teste não iniciou: $errorText $outputText $lastError" }
    function Post-Local($Path,$Payload) { $json=$Payload | ConvertTo-Json -Depth 20 -Compress; return Invoke-RestMethod -Uri "$origin$Path" -Method Post -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($json)) -TimeoutSec 10 -Proxy $null }
    $png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='
    $modal=Post-Local '/api/presell/modal-image/save' @{deliveryId='delivery-normalization';data=$png}
    $mobileModal=Post-Local '/api/presell/modal-image/save' @{deliveryId='delivery-normalization';device='mobile';data=$png}
    $desktopLatest=Post-Local '/api/presell/modal-image/latest' @{deliveryId='delivery-normalization'}
    $mobileLatest=Post-Local '/api/presell/modal-image/latest' @{deliveryId='delivery-normalization';device='mobile'}
    if($modal.path -eq $mobileModal.path -or $desktopLatest.path -ne $modal.path -or $mobileLatest.path -ne $mobileModal.path){throw 'Imagens originais desktop e mobile não ficaram isoladas.'}
    $hash=(Get-FileHash -LiteralPath $modal.path -Algorithm SHA256).Hash.ToLowerInvariant()
    $image=@{path=$modal.path;identity=$hash}
    $norm=@{schemaVersion=1;purpose='normalize_image';deliveryId='delivery-normalization';product='Produto';devices=@('mobile');images=@{desktop=$image;mobile=$image};framing=@{desktopX=50;desktopY=50;desktopZoom=100;mobileX=50;mobileY=50;mobileZoom=100};instructions=@('Preserve o produto.')}
    $request=Post-Local '/api/presell/normalization-request' $norm
    & (Join-Path $project 'scripts\presell-normalization-response.ps1') -RequestPath $request.fdpRequestPath -MobileImage $modal.path -ResponseNumber 1 | Out-Null
    $received=Post-Local '/api/presell/normalization-response' @{deliveryId='delivery-normalization';exchangeId=$request.exchangeId;responseNumber=1}
    if($received.images.Count -ne 1 -or $received.images[0].device -ne 'mobile' -or $received.images[0].identity -cne $hash -or $received.images[0].data -cne $png){throw 'Ciclo HTTP de normalização inválido.'}
    $ref=Post-Local '/api/presell/faq-reference/save' @{deliveryId='delivery-faq-a';data=$png}
    if(-not $ref.found -or $ref.data -cne $png -or $ref.path -notmatch 'referencias-faq-presell'){throw 'Referência não foi salva na pasta própria.'}
    $againRef=Post-Local '/api/presell/faq-reference/latest' @{deliveryId='delivery-faq-a'}
    if(-not $againRef.found -or $againRef.path -cne $ref.path){throw 'Referência não foi recuperada.'}
    if((Post-Local '/api/presell/faq-reference/latest' @{deliveryId='delivery-faq-b'}).found){throw 'Referência vazou entre entregas.'}
    if((Post-Local '/api/presell/modal-image/latest' @{deliveryId='delivery-faq-a'}).found){throw 'Referência alterou imagem de produto.'}
    $logo=Post-Local '/api/presell/brand-logo/save' @{deliveryId='delivery-logo-a';data=$png}
    if(-not $logo.found -or $logo.data -cne $png -or $logo.path -notmatch 'logotipos-presell'){throw 'Logotipo não foi salvo no local próprio.'}
    $again=Post-Local '/api/presell/brand-logo/latest' @{deliveryId='delivery-logo-a'}
    if(-not $again.found -or $again.data -cne $png){throw 'Logotipo não foi recuperado após salvar.'}
    if((Post-Local '/api/presell/brand-logo/latest' @{deliveryId='delivery-logo-b'}).found){throw 'Logotipo vazou para outra entrega.'}
    if((Post-Local '/api/presell/modal-image/latest' @{deliveryId='delivery-logo-a'}).found){throw 'Logotipo contaminou imagem do produto.'}
    $blockedLogo=$false;try{Post-Local '/api/presell/brand-logo/save' @{deliveryId='delivery-logo-a';data='aW52YWxpZG8='} | Out-Null}catch{$blockedLogo=$true}
    if(-not $blockedLogo){throw 'PNG inválido foi aceito como logotipo.'}
    $payload=[ordered]@{sourceDirectory=$source;affiliateUrl='https://example.com/?sub1=a';targets=@([ordered]@{accountId='1234567890';accountName='Conta teste';hpanelDomain='example.com';hostname='produto.example.com';platform='gurumedia';productKey='produto-conta-7890'})}
    $plan=Post-Local '/api/presell/agent-preflight' $payload
    if(-not $plan.ready -or -not $plan.fingerprint -or -not $plan.affiliateLinkChecked) { throw 'A análise não retornou assinatura.' }
    $payload.fingerprint=$plan.fingerprint; $payload.confirmed=$true
    $result=Post-Local '/api/presell/agent-prepare' $payload
    if(-not $result.ready -or @($result.pages).Count -ne 1) { throw 'A preparação não retornou uma página.' }
    $verify=Post-Local '/api/presell/agent-verify' @{pages=@($result.pages)}
    if(-not $verify.ready) { throw 'A verificação da página falhou.' }
    [IO.File]::AppendAllText((Join-Path $result.pages[0].sourceDirectory 'index.html'),'alterada')
    $blocked=$false
    try { Post-Local '/api/presell/agent-verify' @{pages=@($result.pages)} | Out-Null } catch { $blocked=$true }
    if(-not $blocked) { throw 'A verificação aceitou uma página alterada.' }
    if([IO.File]::ReadAllText((Join-Path $source 'index.html')) -match 'track\.js') { throw 'A página-base foi alterada.' }
    Write-Output 'PASS: servidor local, analise, preparacao, verificacao e bloqueio de alteracao'
} finally {
    if($process -and -not $process.HasExited) { Stop-Process -Id $process.Id -Force }
    $absolute=[IO.Path]::GetFullPath($testRoot); $temp=[IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\')+'\'
    if($absolute.StartsWith($temp,[StringComparison]::OrdinalIgnoreCase) -and (Split-Path -Leaf $absolute) -match '^hub-agent-server-test-[0-9a-f]{32}$' -and (Test-Path -LiteralPath $absolute -PathType Container)) { Remove-Item -LiteralPath $absolute -Recurse -Force }
}
