function Get-ClaritySettingsPath {
    param([string]$ProductsRoot)
    if ([string]::IsNullOrWhiteSpace($ProductsRoot) -or -not (Test-Path -LiteralPath $ProductsRoot -PathType Container)) { throw 'A pasta de produtos do Hub não está disponível.' }
    $dir = Join-Path $ProductsRoot 'configuracoes'
    if (Test-Path -LiteralPath $dir) {
        $item = Get-Item -LiteralPath $dir -Force
        if (-not $item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { throw 'Pasta de configurações inválida.' }
    }
    return Join-Path $dir 'clarity.json'
}
function Read-ClaritySettings {
    param([string]$ProductsRoot)
    $path = Get-ClaritySettingsPath $ProductsRoot
    if (-not (Test-Path -LiteralPath $path)) { return @{ ready=$true; enabled=$false; projectId='' } }
    $item = Get-Item -LiteralPath $path -Force
    if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0 -or $item.Length -gt 4096) { throw 'Configuração do Clarity inválida.' }
    $value = Get-Content -LiteralPath $path -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($value.schemaVersion -ne 1 -or $value.enabled -isnot [bool] -or $value.projectId -isnot [string] -or ($value.projectId -ne '' -and $value.projectId -cnotmatch '^[A-Za-z0-9]{1,64}$') -or ($value.enabled -and $value.projectId -eq '')) { throw 'Configuração do Clarity inválida; revise o arquivo local.' }
    return @{ ready=$true; enabled=$value.enabled; projectId=$value.projectId }
}
function Save-ClaritySettings {
    param([string]$ProductsRoot, [object]$Value)
    if ($Value.enabled -isnot [bool] -or $Value.projectId -isnot [string]) { throw 'Informe o estado e o ID do projeto Clarity.' }
    $id = $Value.projectId.Trim()
    if (($id -ne '' -and $id -cnotmatch '^[A-Za-z0-9]{1,64}$') -or ($Value.enabled -and $id -eq '')) { throw 'Informe um ID válido com letras e números; não cole a tag ou uma URL.' }
    $path = Get-ClaritySettingsPath $ProductsRoot
    if (Test-Path -LiteralPath $path) { $null = Read-ClaritySettings $ProductsRoot }
    $dir = Split-Path -Parent $path
    [IO.Directory]::CreateDirectory($dir) | Out-Null
    $null = Get-ClaritySettingsPath $ProductsRoot
    $temp = Join-Path $dir ('.clarity-' + [guid]::NewGuid().ToString('N') + '.tmp')
    $bytes = [Text.UTF8Encoding]::new($false).GetBytes(([ordered]@{schemaVersion=1;enabled=$Value.enabled;projectId=$id} | ConvertTo-Json -Compress))
    $stream = [IO.File]::Open($temp,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
    try { $stream.Write($bytes,0,$bytes.Length) } finally { $stream.Dispose() }
    try {
        if (Test-Path -LiteralPath $path) {
            $backup = Join-Path $dir ('.clarity-' + [guid]::NewGuid().ToString('N') + '.bak')
            [IO.File]::Replace($temp,$path,$backup)
            Remove-Item -LiteralPath $backup -Force
        } else { [IO.File]::Move($temp,$path) }
    } finally { if (Test-Path -LiteralPath $temp) { Remove-Item -LiteralPath $temp -Force } }
    return Read-ClaritySettings $ProductsRoot
}
