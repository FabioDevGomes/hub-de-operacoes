$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '..\scripts\presell-exchange-files.ps1')
$root=Join-Path ([IO.Path]::GetTempPath()) ('hub-exchange-test-'+[guid]::NewGuid().ToString('N'))
function Get-CanonicalExistingPath([string]$Path){return [IO.Path]::GetFullPath($Path)}
function Test-PathWithinDirectory([string]$Path,[string]$Directory){$p=[IO.Path]::GetFullPath($Path).TrimEnd('\');$d=[IO.Path]::GetFullPath($Directory).TrimEnd('\');return $p -ieq $d -or $p.StartsWith($d+'\',[StringComparison]::OrdinalIgnoreCase)}
function Get-AgentPreparedFingerprint([string]$Directory,[string]$ProductsRoot){return 'A'*64}
try {
 [IO.Directory]::CreateDirectory($root)|Out-Null
 $snapshot=@{schemaVersion=1;deliveryId='delivery-test';product='Teste';targets=@(@{accountId='1234567890'})}
 $one=Save-PresellExchangeContext $snapshot $root;$two=Save-PresellExchangeContext $snapshot $root
 if($one.exchangeId -ceq $two.exchangeId -or -not (Test-Path $one.path) -or -not (Test-Path $two.path)){throw 'Contextos não foram preservados.'}
 $result=@{schemaVersion=1;deliveryId='delivery-test';exchangeId=$one.exchangeId;pages=@()}|ConvertTo-Json -Depth 4
 [IO.File]::WriteAllText((Join-Path $one.directory ('resultado-'+$one.exchangeId+'.json')),$result)
 if((Read-PresellExchangeResult $root 'delivery-test' $one.exchangeId).exchangeId -cne $one.exchangeId){throw 'Resultado não foi lido.'}
 try {Read-PresellExchangeResult $root 'delivery-test' '../escape';throw 'Identificador inválido foi aceito.'}catch{if($_.Exception.Message -notmatch 'inválido'){throw}}
 $page=Join-Path $root 'page';[IO.Directory]::CreateDirectory($page)|Out-Null
 $html='<html><head><script src="https://track.travenzo.shop/track.js" data-product-key="teste-7890" data-presell-host="shop.example.com"></script></head><body><a href="https://example.org/offer">offer</a></body></html>'
 [IO.File]::WriteAllText((Join-Path $page 'index.html'),$html)
 $target=@{accountId='1234567890';publicUrl='https://shop.example.com';hpanelDomain='example.com';productKey='teste-7890'}
 $p=@{accountId='1234567890';publicUrl='https://shop.example.com';hpanelDomain='example.com';productKey='teste-7890';sourceDirectory=$page;fingerprint=('A'*64)}
 $payload=@{snapshot=@{affiliateUrl='https://example.org/offer';targets=@($target)};pages=@($p)}
 Test-PresellExchangePages $payload $root
 $p.productKey='wrong';try{Test-PresellExchangePages $payload $root;throw 'Conta incorreta aceita.'}catch{if($_.Exception.Message -notmatch 'corresponde'){throw}}
 $p.productKey='teste-7890';[IO.File]::WriteAllText((Join-Path $page 'index.html'),$html.Replace('shop.example.com','wrong.example.com'))
 try{Test-PresellExchangePages $payload $root;throw 'Tracking incorreto aceito.'}catch{if($_.Exception.Message -notmatch 'Tracking'){throw}}
 Write-Output 'PASS: contextos preservados, resultado associado e caminhos inválidos recusados.'
} finally {if((Split-Path -Leaf $root) -match '^hub-exchange-test-[0-9a-f]{32}$' -and (Test-Path $root)){Remove-Item -LiteralPath $root -Recurse -Force}}
