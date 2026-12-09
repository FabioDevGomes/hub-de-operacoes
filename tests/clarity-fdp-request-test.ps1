$ErrorActionPreference='Stop'
$repo=Join-Path $PSScriptRoot '..'
. (Join-Path $repo 'scripts\presell-exchange-files.ps1')
function Get-CanonicalExistingPath([string]$Path){return [IO.Path]::GetFullPath($Path)}
function Test-PathWithinDirectory([string]$Path,[string]$Directory){$p=[IO.Path]::GetFullPath($Path).TrimEnd('\');$d=[IO.Path]::GetFullPath($Directory).TrimEnd('\');return $p -ieq $d -or $p.StartsWith($d+'\',[StringComparison]::OrdinalIgnoreCase)}
$root=Join-Path ([IO.Path]::GetTempPath()) ('clarity-fdp-test-'+[guid]::NewGuid().ToString('N'))
try {
 [IO.Directory]::CreateDirectory($root)|Out-Null
 $snap=@{schemaVersion=1;deliveryId='delivery-test';product='Teste';targets=@(@{accountId='1234567890'});instructions=@('original')}
 $disabled=Save-PresellExchangeContext $snap $root
 $req=Get-Content -LiteralPath $disabled.fdpRequestPath -Raw -Encoding UTF8 | ConvertFrom-Json
 if($req.dados.clarity.enabled -ne $false -or $req.dados.clarity.projectId -ne ''){throw 'Estado desativado incorreto.'}
 Save-ClaritySettings $root ([PSCustomObject]@{enabled=$true;projectId='test123'}) | Out-Null
 $enabled=Save-PresellExchangeContext $snap $root
 $req=Get-Content -LiteralPath $enabled.fdpRequestPath -Raw -Encoding UTF8 | ConvertFrom-Json
 $context=Get-Content -LiteralPath $enabled.path -Raw -Encoding UTF8 | ConvertFrom-Json
 if(-not $req.dados.clarity.enabled -or $req.dados.clarity.projectId -ne 'test123' -or $context.snapshot.clarity.projectId -ne 'test123'){throw 'Estado ativo incorreto.'}
 if(-not ($req.instrucoes -match 'dados.clarity') -or $req.dados.instructions[0] -ne 'original'){throw 'Instruções não preservadas.'}
 Save-ClaritySettings $root ([PSCustomObject]@{enabled=$false;projectId='test123'}) | Out-Null
 $old=Get-Content -LiteralPath $enabled.fdpRequestPath -Raw -Encoding UTF8 | ConvertFrom-Json
 if(-not $old.dados.clarity.enabled){throw 'Histórico foi modificado.'}
 Write-Output 'PASS: Request desativada e ativa, contexto, instruções e histórico.'
} finally {if((Split-Path -Leaf $root) -match '^clarity-fdp-test-[0-9a-f]{32}$' -and (Test-Path $root)){Remove-Item -LiteralPath $root -Recurse -Force}}
