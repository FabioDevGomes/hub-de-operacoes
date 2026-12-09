$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '..\scripts\presell-asset-scope.ps1')
$popup=Get-PresellAssetScope -DeliveryId 'delivery-123' -PresellType 'popup'
$legacy=Get-PresellAssetScope -DeliveryId 'delivery-123'
$robust=Get-PresellAssetScope -DeliveryId 'delivery-123' -PresellType 'robusta'
if($popup -ne $legacy -or $robust -eq $popup){throw 'Escopos de imagem inválidos.'}
$name=$robust+'-'+'a'*32+'.png'
if($name -match ('^'+[regex]::Escape($popup)+'-[0-9a-f]{32}[.]png$')){throw 'Pop-up reconheceu imagem robusta.'}
if($name -notmatch ('^'+[regex]::Escape($robust)+'-[0-9a-f]{32}[.]png$')){throw 'Imagem robusta não reconhecida.'}
try { Get-PresellAssetScope -DeliveryId 'delivery-123' -PresellType 'desconhecida'; throw 'Tipo inválido aceito.' } catch [ArgumentException] { }
'PASS: imagens das versões isoladas'
