$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '..\scripts\asset-studio-capture.ps1')
$first=[pscustomobject]@{type='page';webSocketDebuggerUrl='ws://127.0.0.1:9222/devtools/page/first'}
$second=[pscustomobject]@{type='page';webSocketDebuggerUrl='ws://127.0.0.1:9222/devtools/page/second'}
$nested=[object[]]::new(1);$nested[0]=[object[]]@($first,$second)
$target=Select-AssetStudioPageTarget -Targets $nested
if($target.webSocketDebuggerUrl -cne $first.webSocketDebuggerUrl){throw 'Selecao de aba aninhada falhou.'}
$invalid=Select-AssetStudioPageTarget -Targets @([pscustomobject]@{type='page';webSocketDebuggerUrl=@('ws://one','ws://two')})
if($null -ne $invalid){throw 'URL ambigua foi aceita.'}
if(-not (Test-AssetStudioBlockedPage ([pscustomobject]@{title='';bodyText='Sorry, you have been blocked. You are unable to access lpservhub.com';cloudflareError=$false}))){throw 'Pagina de bloqueio foi aceita.'}
if(-not (Test-AssetStudioBlockedPage ([pscustomobject]@{title='Just a moment...';bodyText='Checking your browser, Cloudflare';cloudflareError=$false}))){throw 'Desafio de seguranca foi aceito.'}
if(-not (Test-AssetStudioBlockedPage ([pscustomobject]@{title='403 Forbidden';bodyText='403 Forbidden';cloudflareError=$false}))){throw 'Pagina 403 foi aceita.'}
if(Test-AssetStudioBlockedPage ([pscustomobject]@{title='VL Plus';bodyText='Explore the offer';cloudflareError=$false})){throw 'Pagina normal foi bloqueada.'}
Write-Output 'PASS: selecao de aba e bloqueio de paginas de seguranca'
