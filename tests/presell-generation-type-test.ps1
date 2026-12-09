$ErrorActionPreference='Stop'
$taskProject=Split-Path -Parent $PSScriptRoot
. (Join-Path $taskProject 'scripts\presell-agent-files.ps1')
$taskRoot=Join-Path ([IO.Path]::GetTempPath()) ('hub-presell-type-test-'+[Guid]::NewGuid().ToString('N'))
function Resolve-SafeDestination([string]$Value) {
 $full=[IO.Path]::GetFullPath($Value)
 if (-not $full.StartsWith($taskRoot.TrimEnd('\')+'\',[StringComparison]::OrdinalIgnoreCase)) { throw 'fora da raiz' }
 return $full
}
function Get-CanonicalExistingPath([string]$Path) { return [IO.Path]::GetFullPath($Path) }
function Test-PathWithinDirectory([string]$Path,[string]$Directory) {
 $item=[IO.Path]::GetFullPath($Path).TrimEnd('\'); $base=[IO.Path]::GetFullPath($Directory).TrimEnd('\')
 return $item -ieq $base -or $item.StartsWith($base+'\',[StringComparison]::OrdinalIgnoreCase)
}
try {
 $source=Join-Path $taskRoot 'produto\base'
 [IO.Directory]::CreateDirectory($source)|Out-Null
 [IO.File]::WriteAllText((Join-Path $source 'index.html'),'<html><head></head><body><a data-track-gurumedia href="https://example.com/">Oferta</a></body></html>')
 $payload=[PSCustomObject]@{sourceDirectory=$source;affiliateUrl='https://example.com/';targets=@([PSCustomObject]@{accountId='1234567890';accountName='Conta';hpanelDomain='example.com';hostname='produto.example.com';productKey='produto';platform='gurumedia'})}
 $popup=Get-AgentPagePlan $payload $taskRoot
 $payload | Add-Member -NotePropertyName presellType -NotePropertyValue 'robusta'
 $robust=Get-AgentPagePlan $payload $taskRoot
 if($popup.targets[0].destination -eq $robust.targets[0].destination){throw 'Versões compartilham a pasta.'}
 if($robust.targets[0].destination -notmatch ' robusta$'){throw 'Destino robusto não identificado.'}
 [IO.Directory]::CreateDirectory($popup.targets[0].destination)|Out-Null
 $robustAgain=Get-AgentPagePlan $payload $taskRoot
 if($robustAgain.targets[0].destination -ne $robust.targets[0].destination){throw 'A pasta pop-up impediu a robusta.'}
 'PASS: pastas de Pré-sell isoladas'
} finally {
 $resolved=[IO.Path]::GetFullPath($taskRoot)
 if($resolved.StartsWith([IO.Path]::GetFullPath([IO.Path]::GetTempPath()),[StringComparison]::OrdinalIgnoreCase) -and (Split-Path -Leaf $resolved) -match '^hub-presell-type-test-[0-9a-f]{32}$' -and (Test-Path -LiteralPath $resolved -PathType Container)){Remove-Item -LiteralPath $resolved -Recurse -Force}
}
