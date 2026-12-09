$ErrorActionPreference='Stop'
$project=Split-Path -Parent $PSScriptRoot
$root=Join-Path ([IO.Path]::GetTempPath()) ('hub-exchange-e2e-'+[guid]::NewGuid().ToString('N'));$process=$null
try {
 $base=Join-Path $root 'produto\base';[IO.Directory]::CreateDirectory((Join-Path $base 'assets'))|Out-Null
 $png=[Convert]::FromBase64String('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=')
 $image=Join-Path $base 'assets\produto-modal.png';[IO.File]::WriteAllBytes($image,$png);$hash=(Get-FileHash $image -Algorithm SHA256).Hash.ToLowerInvariant()
 [IO.File]::WriteAllText((Join-Path $base 'index.html'),'<html><head></head><body><div class="visual"></div><a data-track-gurumedia href="https://example.org/offer">Oferta</a></body></html>')
 $probe=[Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback,0);$probe.Start();$port=([Net.IPEndPoint]$probe.LocalEndpoint).Port;$probe.Stop()
 $argsLine='-NoProfile -ExecutionPolicy Bypass -File "{0}" -Port {1} -ProductsRoot "{2}"' -f (Join-Path $project 'scripts\serve-panel.ps1'),$port,$root
 $process=Start-Process powershell.exe -ArgumentList $argsLine -WorkingDirectory $project -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $root 'server-out.txt') -RedirectStandardError (Join-Path $root 'server-error.txt')
 $origin="http://127.0.0.1:$port";$ready=$false
 for($i=0;$i -lt 50;$i++){try{$h=Invoke-RestMethod "$origin/api/presell/health" -TimeoutSec 1 -Proxy $null;if($h.presellApi){$ready=$true;break}}catch{};Start-Sleep -Milliseconds 200}
 if(-not $ready){throw 'Servidor isolado indisponível.'}
 function Post-Local($route,$body){return Invoke-RestMethod -Uri ($origin+$route) -Method Post -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes(($body|ConvertTo-Json -Depth 20 -Compress))) -Proxy $null}
 $snapshot=@{schemaVersion=1;deliveryId='delivery-test';product='Produto';country='US';managerId='1234567890';affiliateUrl='https://example.org/offer';platform='gurumedia';assets=@{};framing=@{imageIdentity=$hash;values=@{desktopX=50;desktopY=50;desktopZoom=100;mobileX=50;mobileY=50;mobileZoom=100}};targets=@(@{accountId='1234567890';accountName='Teste';hpanelDomain='example.com';publicUrl='https://produto.example.com';productKey='produto-7890'})}
 $snapshot.checklistVersion=1
 $checks=@{};foreach($name in @('imagem','preenchimento','enquadramento','desktop_fechado','desktop_aberto','celular_fechado','celular_aberto','previa')){$checks[$name]=@{situacao='concluido';observacao='teste isolado'}}
 $checkPath=Join-Path $root 'verificacao.json';[IO.File]::WriteAllText($checkPath,($checks|ConvertTo-Json -Depth 5))
 $snapshot.ultimaResponse=@{idRequest='anterior';numero=2;situacao='concluida';resumo='Ajuste no celular'}
 $exchange=Post-Local '/api/presell/exchange-context' $snapshot
 $savedRequest=Get-Content -Raw -Encoding UTF8 $exchange.fdpRequestPath | ConvertFrom-Json
 if($savedRequest.dados.ultimaResponse.resumo -cne 'Ajuste no celular'){throw 'Resumo anterior ausente no Request FDP.'}
 $shadowDir=Join-Path $root 'troca-presell-teste\delivery-test';[IO.Directory]::CreateDirectory($shadowDir)|Out-Null
 $shadow=Join-Path $shadowDir ('contexto-'+$exchange.exchangeId+'.json');$modified=Get-Content -LiteralPath $exchange.path -Raw -Encoding UTF8|ConvertFrom-Json;$modified.snapshot.framing.values.mobileZoom=105;[IO.File]::WriteAllText($shadow,($modified|ConvertTo-Json -Depth 20),[Text.UTF8Encoding]::new($false))
 $testProc=Start-Process powershell.exe -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-File',('"'+(Join-Path $project 'scripts\presell-exchange-prepare.ps1')+'"'),'-ContextPath',('"'+$shadow+'"'),'-SourceDirectory',('"'+$base+'"'),'-Port',[string]$port,'-VerificacaoPath',('"'+$checkPath+'"')) -WindowStyle Hidden -PassThru -Wait -RedirectStandardError (Join-Path $root 'erro-enquadramento.txt')
 if($testProc.ExitCode -eq 0 -or -not ((Get-Content -LiteralPath (Join-Path $root 'erro-enquadramento.txt') -Raw -Encoding UTF8) -match 'difere da Request')){throw 'Alteração silenciosa do enquadramento não foi bloqueada.'}
 & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $project 'scripts\presell-exchange-prepare.ps1') -ContextPath $exchange.path -SourceDirectory $base -Port $port -VerificacaoPath $checkPath
 if($LASTEXITCODE -ne 0){throw 'Preparador falhou.'}
 $result=Post-Local '/api/presell/exchange-result' @{deliveryId='delivery-test';exchangeId=$exchange.exchangeId}
 $verification=Post-Local '/api/presell/exchange-verify' @{snapshot=$snapshot;pages=$result.pages}
 if($result.verificacao.imagem.situacao -cne 'concluido'){throw 'Lista de verificação ausente na Response.'}
 if(-not $verification.ready -or $result.pages.Count -ne 1){throw 'A versão preparada não foi verificada.'}
 $base2=Join-Path $root 'versao2\base';[IO.Directory]::CreateDirectory((Split-Path -Parent $base2))|Out-Null;Copy-Item -LiteralPath $base -Destination $base2 -Recurse
 & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $project 'scripts\presell-exchange-prepare.ps1') -ContextPath $exchange.path -SourceDirectory $base2 -Port $port -ResponseNumber 2 -VerificacaoPath $checkPath
 if($LASTEXITCODE -ne 0){throw 'Segunda resposta falhou.'}
 $result=Post-Local '/api/presell/exchange-result' @{deliveryId='delivery-test';exchangeId=$exchange.exchangeId}
 if($result.fdpNumero -ne 2){throw 'Segunda resposta não foi selecionada.'}
 [IO.File]::AppendAllText((Join-Path $result.pages[0].sourceDirectory 'index.html'),'modified')
 $rejected=$false;try{Post-Local '/api/presell/exchange-verify' @{snapshot=$snapshot;pages=$result.pages}|Out-Null}catch{$rejected=$true};if(-not $rejected){throw 'Mudança posterior foi aceita.'}
 Write-Output 'PASS: contexto, preparação, recebimento, tracking e rejeição de arquivo alterado.'
}finally{
 if($process -and -not $process.HasExited){Stop-Process -Id $process.Id -Force}
 $absolute=[IO.Path]::GetFullPath($root);$temp=[IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\')+'\'
 if($absolute.StartsWith($temp,[StringComparison]::OrdinalIgnoreCase) -and (Split-Path -Leaf $absolute) -match '^hub-exchange-e2e-[0-9a-f]{32}$' -and (Test-Path -LiteralPath $absolute -PathType Container)){Remove-Item -LiteralPath $absolute -Recurse -Force}
}
