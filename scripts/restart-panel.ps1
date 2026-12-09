[CmdletBinding()]
param(
    [Parameter(Mandatory)][int]$ServerProcessId,
    [Parameter(Mandatory)][long]$ServerProcessStartUtcTicks,
    [int]$Port = 8765,
    [string]$ProductsRoot
)

$ErrorActionPreference = 'Stop'
$deadline = [DateTime]::UtcNow.AddSeconds(30)

while ([DateTime]::UtcNow -lt $deadline) {
    $serverProcess = Get-Process -Id $ServerProcessId -ErrorAction SilentlyContinue
    if ($null -eq $serverProcess) { break }
    try { $matchesOriginalProcess = $serverProcess.StartTime.ToUniversalTime().Ticks -eq $ServerProcessStartUtcTicks }
    catch { $matchesOriginalProcess = $false }
    if (-not $matchesOriginalProcess) { break }
    Start-Sleep -Milliseconds 200
}

$remainingProcess = Get-Process -Id $ServerProcessId -ErrorAction SilentlyContinue
if ($null -ne $remainingProcess) {
    try { $stillOriginalProcess = $remainingProcess.StartTime.ToUniversalTime().Ticks -eq $ServerProcessStartUtcTicks }
    catch { $stillOriginalProcess = $false }
    if ($stillOriginalProcess) { throw 'O servidor anterior não encerrou dentro do tempo esperado.' }
}

# O servidor central é um processo separado; sem reiniciá-lo o Hub mantém código antigo.
$projectRoot = Split-Path -Parent $PSScriptRoot
$centralFlag = Join-Path $projectRoot 'data-local\central-compartilhada.flag'
if (Test-Path -LiteralPath $centralFlag -PathType Leaf) {
    if ((Get-Content -LiteralPath $centralFlag -Raw).Trim() -cne 'hub-central-write-v1') { throw 'Configuração central inválida.' }
    $centralDatabase = [IO.Path]::GetFullPath((Join-Path $projectRoot 'data-local\base-central-compartilhada.sqlite'))
    $centralHealth = Invoke-RestMethod -Uri 'http://127.0.0.1:18782/health' -TimeoutSec 2 -Proxy $null
    if ($centralHealth.service -cne 'hub-central-write-v1' -or $centralHealth.hubPort -ne $Port -or $centralHealth.database -cne $centralDatabase) {
        throw 'Serviço central não corresponde à base deste Hub; reinício cancelado.'
    }
    $listener = @(Get-NetTCPConnection -LocalAddress '127.0.0.1' -LocalPort 18782 -State Listen)
    if ($listener.Count -ne 1) { throw 'Não foi possível identificar o processo central com segurança.' }
    $centralProcessId = [int]$listener[0].OwningProcess
    $centralProcess = Get-CimInstance Win32_Process -Filter "ProcessId = $centralProcessId"
    $centralScript = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot 'central-isolada\server-escrita.mjs'))
    if ($centralProcess.Name -ine 'node.exe' -or -not $centralProcess.CommandLine.Contains($centralScript) -or -not $centralProcess.CommandLine.Contains($centralDatabase)) {
        throw 'O processo da porta central não corresponde a este Hub; reinício cancelado.'
    }
    Stop-Process -Id $centralProcessId
    $centralWait = [DateTime]::UtcNow.AddSeconds(15)
    while ((Get-Process -Id $centralProcessId -ErrorAction SilentlyContinue) -and [DateTime]::UtcNow -lt $centralWait) { Start-Sleep -Milliseconds 200 }
    if (Get-Process -Id $centralProcessId -ErrorAction SilentlyContinue) { throw 'O serviço central não encerrou no tempo esperado.' }
}

$launcher = Join-Path $PSScriptRoot 'iniciar-painel.ps1'
$launchParameters = @{ Port = $Port; NoOpenBrowser = $true }
. (Join-Path $PSScriptRoot 'restart-products-root.ps1')
$restartProductsRoot = Resolve-RestartProductsRoot -ConfigPath (Join-Path $projectRoot 'data-local\products-root.txt') -PreviousRoot $ProductsRoot
if (-not [string]::IsNullOrWhiteSpace($restartProductsRoot)) { $launchParameters.ProductsRoot = $restartProductsRoot }
& $launcher @launchParameters
