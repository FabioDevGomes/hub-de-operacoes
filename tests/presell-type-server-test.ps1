$ErrorActionPreference='Stop'
$project=Split-Path -Parent $PSScriptRoot
$root=Join-Path ([IO.Path]::GetTempPath()) ('hub-type-server-test-'+[Guid]::NewGuid().ToString('N'))
$process=$null
try {
 [IO.Directory]::CreateDirectory($root)|Out-Null
 $probe=[Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback,0);$probe.Start();$port=([Net.IPEndPoint]$probe.LocalEndpoint).Port;$probe.Stop()
 $server=Join-Path $project 'scripts\serve-panel.ps1'
 $arguments='-NoProfile -File "{0}" -Port {1} -ProductsRoot "{2}"' -f $server,$port,$root
 $process=Start-Process -FilePath 'pwsh.exe' -ArgumentList $arguments -WorkingDirectory $project -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $root 'out.txt') -RedirectStandardError (Join-Path $root 'err.txt')
 $origin="http://127.0.0.1:$port";$ready=$false
 for($i=0;$i -lt 60;$i++){try{$health=Invoke-RestMethod -Uri "$origin/api/presell/health" -TimeoutSec 1 -Proxy $null;if($health.presellApi){$ready=$true;break}}catch{};Start-Sleep -Milliseconds 200}
 if(-not $ready){throw 'Servidor isolado não iniciou.'}
 function Post([string]$endpoint,[object]$payload){return Invoke-RestMethod -Uri "$origin$endpoint" -Method Post -ContentType 'application/json' -Body ($payload|ConvertTo-Json -Depth 8 -Compress) -Headers @{Origin=$origin} -Proxy $null}
 $png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aXkAAAAASUVORK5CYII='
 $popup=Post '/api/presell/ads-image/save' @{deliveryId='delivery-test';data=$png}
 $robust=Post '/api/presell/ads-image/save' @{deliveryId='delivery-test';presellType='robusta';data=$png}
 if($popup.path -eq $robust.path){throw 'As imagens compartilharam arquivo.'}
 $againPopup=Post '/api/presell/ads-image/latest' @{deliveryId='delivery-test'}
 $againRobust=Post '/api/presell/ads-image/latest' @{deliveryId='delivery-test';presellType='robusta'}
 if($againPopup.path -ne $popup.path -or $againRobust.path -ne $robust.path){throw 'Consulta retornou imagem da versão errada.'}
 $second=Post '/api/presell/ads-image/save' @{deliveryId='delivery-test';slot=2;data=$png}
 $secondRead=Post '/api/presell/ads-image/latest' @{deliveryId='delivery-test';slot=2}
 $firstRead=Post '/api/presell/ads-image/latest' @{deliveryId='delivery-test';slot=1}
 if($second.path -ne $secondRead.path -or $firstRead.path -ne $popup.path -or $second.path -eq $popup.path){throw 'Posições de imagens não ficaram isoladas.'}
 $invalid=$false;try{Post '/api/presell/ads-image/latest' @{deliveryId='delivery-test';presellType='invalida'}|Out-Null}catch{$invalid=$true}
 if(-not $invalid){throw 'Tipo inválido aceito.'}
 'PASS: servidor mantém imagens das versões isoladas'
} finally {
 if($process -and -not $process.HasExited){Stop-Process -Id $process.Id -Force}
 $absolute=[IO.Path]::GetFullPath($root);$temp=[IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\')+'\'
 if($absolute.StartsWith($temp,[StringComparison]::OrdinalIgnoreCase) -and (Split-Path -Leaf $absolute) -match '^hub-type-server-test-[0-9a-f]{32}$' -and (Test-Path -LiteralPath $absolute -PathType Container)){Remove-Item -LiteralPath $absolute -Recurse -Force}
}
