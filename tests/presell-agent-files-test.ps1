$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot '..\scripts\presell-agent-files.ps1')
$testRoot = Join-Path ([IO.Path]::GetTempPath()) ('hub-agent-test-' + [Guid]::NewGuid().ToString('N'))
function Resolve-SafeDestination([string]$Value) {
    $full=[IO.Path]::GetFullPath($Value)
    if (-not $full.StartsWith($testRoot.TrimEnd('\')+'\',[StringComparison]::OrdinalIgnoreCase)) { throw 'fora da raiz' }
    return $full
}
function Get-CanonicalExistingPath([string]$Path) { return [IO.Path]::GetFullPath($Path) }
function Test-PathWithinDirectory([string]$Path,[string]$Directory) {
    $path=[IO.Path]::GetFullPath($Path).TrimEnd('\'); $directory=[IO.Path]::GetFullPath($Directory).TrimEnd('\')
    return $path -ieq $directory -or $path.StartsWith($directory+'\',[StringComparison]::OrdinalIgnoreCase)
}
try {
    $source=Join-Path $testRoot 'produto\base'
    [IO.Directory]::CreateDirectory((Join-Path $source 'assets')) | Out-Null
    [IO.File]::WriteAllText((Join-Path $source 'index.html'),'<html><head></head><body><article class="card"><div class="visual" role="img"></div><details><summary>FAQ</summary></details></article><a href="https://example.com/?sub1=a&amp;sub5=b">Oferta</a></body></html>')
    [IO.File]::WriteAllText((Join-Path $source 'assets\imagem.png'),'imagem')
    [IO.File]::WriteAllText((Join-Path $source 'assets\produto-modal.png'),'imagem aprovada')
    $payload=[PSCustomObject]@{ sourceDirectory=$source; targets=@(
        [PSCustomObject]@{ accountId='1234567890'; accountName='Conta A'; hpanelDomain='example.com'; hostname='produto.example.com'; productKey='produto-conta-7890' },
        [PSCustomObject]@{ accountId='1234567891'; accountName='Conta B'; hpanelDomain='example.net'; hostname='produto.example.net'; productKey='produto-conta-7891' }
    ) }
    $payload | Add-Member affiliateUrl 'https://example.com/?sub1=a&sub5=b'
    foreach($target in $payload.targets) { $target | Add-Member platform 'gurumedia' }
    $rejected=$false
    try { Get-AgentPagePlan $payload $testRoot | Out-Null } catch { $rejected=$true }
    if (-not $rejected) { throw 'Link sem atributo nem host reconhecido foi aceito.' }
    $basePath=Join-Path $source 'index.html'
    $base=[IO.File]::ReadAllText($basePath)
    [IO.File]::WriteAllText($basePath,$base.Replace('<a href=', '<a data-href=').Replace('<a data-href=', '<a data-track-gurumedia data-href='))
    $rejected=$false
    try { Get-AgentPagePlan $payload $testRoot | Out-Null } catch { $rejected=$true }
    if (-not $rejected) { throw 'data-href foi aceito como link direto.' }
    [IO.File]::WriteAllText($basePath,$base.Replace('<a href=', '<!-- <a data-track-gurumedia href=').Replace('>Oferta</a>', '>Oferta</a> -->'))
    $rejected=$false
    try { Get-AgentPagePlan $payload $testRoot | Out-Null } catch { $rejected=$true }
    if (-not $rejected) { throw 'Link em comentário foi aceito como CTA.' }
    [IO.File]::WriteAllText($basePath,$base.Replace('<a href=', '<a data-track-gurumedia href='))
    $values=[PSCustomObject]@{desktopX=53;desktopY=33;desktopZoom=125;mobileX=42;mobileY=70;mobileZoom=150}
    $identity=(Get-FileHash -LiteralPath (Join-Path $source 'assets\produto-modal.png') -Algorithm SHA256).Hash.ToLowerInvariant()
    $payload | Add-Member framing ([PSCustomObject]@{values=$values;imageIdentity=$identity})
    $values.desktopZoom=50;$values.mobileZoom=64
    if(-not (Get-AgentPagePlan $payload $testRoot).framingChecked){throw 'O zoom abaixo de 100% deve ser aceito.'}
    $values.desktopZoom=300;$values.mobileZoom=300
    if(-not (Get-AgentPagePlan $payload $testRoot).framingChecked){throw 'Zoom de 300% deve ser aceito.'}
    $values.desktopX=-100;$values.mobileX=-100
    if(-not (Get-AgentPagePlan $payload $testRoot).framingChecked){throw 'Horizontal de -100 deve ser aceito.'}
    $values.desktopX=-101;$rejected=$false;try{Get-AgentPagePlan $payload $testRoot | Out-Null}catch{$rejected=$true}
    if(-not $rejected){throw 'Horizontal abaixo de -100 deve ser recusado.'};$values.desktopX=53;$values.mobileX=42
    $values.desktopZoom=301;$rejected=$false
    try { Get-AgentPagePlan $payload $testRoot | Out-Null } catch { $rejected=$true }
    if(-not $rejected){throw 'Zoom acima de 300% deve ser recusado.'}
    $values.desktopZoom=49;$rejected=$false
    try {Get-AgentPagePlan $payload $testRoot | Out-Null} catch {$rejected=$true}
    if(-not $rejected){throw 'Zoom abaixo de 50% deve ser recusado.'}
    $values.desktopZoom=125;$values.mobileZoom=150
    $edge=[PSCustomObject]@{values=[PSCustomObject]@{desktopX=0;desktopY=0;desktopZoom=100;mobileX=100;mobileY=100;mobileZoom=200}}
    $modelCss=[IO.File]::ReadAllText((Join-Path $PSScriptRoot '..\src\copy-ficha\presell-framing-model.css'))
    $edgeHtml=Add-AgentFraming -Html ([IO.File]::ReadAllText($basePath)) -Framing $edge -HasWebp $false -ModelCss $modelCss
    if($edgeHtml -notmatch '--hub-x:-50%;--hub-y:-50%;--hub-scale:1' -or $edgeHtml -notmatch '--hub-x:50%;--hub-y:50%;--hub-scale:2' -or -not $edgeHtml.Contains($modelCss)) { throw 'Extremos de enquadramento divergentes do modelo compartilhado.' }
    $plan=Get-AgentPagePlan $payload $testRoot
    $payload | Add-Member fingerprint $plan.fingerprint
    $payload | Add-Member confirmed $true
    $values.desktopX=54
    $rejected=$false
    try { New-AgentPages $payload $testRoot 'https://track.travenzo.shop/track.js' 'https://track.travenzo.shop/collect.php' | Out-Null } catch { $rejected=$true }
    if (-not $rejected) { throw 'Mudança do enquadramento depois da análise não foi recusada.' }
    $values.desktopX=53
    $payload.framing.imageIdentity=('0' * 64)
    $rejected=$false
    try { Get-AgentPagePlan $payload $testRoot | Out-Null } catch { $rejected=$true }
    if (-not $rejected) { throw 'Imagem diferente da aprovada não foi recusada.' }
    $payload.framing.imageIdentity=$identity
    $result=New-AgentPages $payload $testRoot 'https://track.travenzo.shop/track.js' 'https://track.travenzo.shop/collect.php'
    if (-not $result.ready -or @($result.pages).Count -ne 2) { throw 'Preparação não criou duas páginas.' }
    $first=[IO.File]::ReadAllText((Join-Path $result.pages[0].sourceDirectory 'index.html'))
    $second=[IO.File]::ReadAllText((Join-Path $result.pages[1].sourceDirectory 'index.html'))
    if ($first -notmatch 'produto-conta-7890' -or $second -notmatch 'produto-conta-7891' -or $first -notmatch 'sub1=a&amp;sub5=b') { throw 'Tracking ou link incorreto.' }
    if ($first -notmatch '--hub-x:3%;--hub-y:-17%;--hub-scale:1\.25' -or $first -notmatch '--hub-x:-8%;--hub-y:20%;--hub-scale:1\.5' -or -not $first.Contains($modelCss)) { throw 'Os ajustes de enquadramento não chegaram à página.' }
    if ([IO.File]::ReadAllText((Join-Path $source 'index.html')) -match 'track\.js') { throw 'A página-base foi alterada.' }
    $before=Get-AgentPreparedFingerprint $result.pages[0].sourceDirectory $testRoot
    if ($before -cne $result.pages[0].fingerprint) { throw 'A assinatura da página preparada não confere.' }
    [IO.File]::AppendAllText((Join-Path $result.pages[0].sourceDirectory 'index.html'),'alteracao')
    $after=Get-AgentPreparedFingerprint $result.pages[0].sourceDirectory $testRoot
    if ($before -ceq $after) { throw 'Alteração após revisão não foi detectada.' }
    $rejected=$false
    try { Get-AgentPagePlan $payload $testRoot | Out-Null } catch { $rejected=$true }
    if (-not $rejected) { throw 'Destino existente não foi recusado.' }
    Write-Output 'PASS: cópias, tracking, preservação e bloqueio de sobrescrita'
} finally {
    if ((Split-Path -Leaf $testRoot) -match '^hub-agent-test-[0-9a-f]{32}$' -and (Test-Path -LiteralPath $testRoot -PathType Container)) { Remove-Item -LiteralPath $testRoot -Recurse -Force }
}
