function Get-AnalyticsSettingsPath {
    param([string]$ProductsRoot)
    if([string]::IsNullOrWhiteSpace($ProductsRoot) -or -not (Test-Path -LiteralPath $ProductsRoot -PathType Container)){throw 'A pasta de produtos do Hub não está disponível.'}
    $dir=Join-Path $ProductsRoot 'configuracoes'
    if(Test-Path -LiteralPath $dir){$item=Get-Item -LiteralPath $dir -Force;if(-not $item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0){throw 'Pasta de configurações inválida.'}}
    return Join-Path $dir 'analytics.json'
}
function Read-AnalyticsSettings {
    param([string]$ProductsRoot)
    $path=Get-AnalyticsSettingsPath $ProductsRoot
    if(-not (Test-Path -LiteralPath $path)){return @{ready=$true;enabled=$false;measurementId=''}}
    $item=Get-Item -LiteralPath $path -Force
    if($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0 -or $item.Length -gt 4096){throw 'Configuração GA4 inválida.'}
    $value=Get-Content -LiteralPath $path -Raw -Encoding UTF8 | ConvertFrom-Json
    if($value.schemaVersion -ne 1 -or $value.enabled -isnot [bool] -or $value.measurementId -isnot [string] -or ($value.measurementId -ne '' -and $value.measurementId -cnotmatch '^G-[A-Z0-9]{4,32}$') -or ($value.enabled -and $value.measurementId -eq '')){throw 'Configuração GA4 inválida.'}
    return @{ready=$true;enabled=$value.enabled;measurementId=$value.measurementId}
}
function Save-AnalyticsSettings {
    param([string]$ProductsRoot,[object]$Value)
    if($Value.enabled -isnot [bool] -or $Value.measurementId -isnot [string]){throw 'Informe o estado e o ID de métricas GA4.'}
    $id=$Value.measurementId.Trim().ToUpperInvariant()
    if(($id -ne '' -and $id -cnotmatch '^G-[A-Z0-9]{4,32}$') -or ($Value.enabled -and $id -eq '')){throw 'Informe o ID de métricas iniciado por G-.'}
    $path=Get-AnalyticsSettingsPath $ProductsRoot;if(Test-Path -LiteralPath $path){$null=Read-AnalyticsSettings $ProductsRoot}
    $dir=Split-Path -Parent $path;[IO.Directory]::CreateDirectory($dir)|Out-Null;$null=Get-AnalyticsSettingsPath $ProductsRoot
    $temp=Join-Path $dir ('.analytics-'+[guid]::NewGuid().ToString('N')+'.tmp')
    $bytes=[Text.UTF8Encoding]::new($false).GetBytes(([ordered]@{schemaVersion=1;enabled=$Value.enabled;measurementId=$id}|ConvertTo-Json -Compress))
    $stream=[IO.File]::Open($temp,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None);try{$stream.Write($bytes,0,$bytes.Length)}finally{$stream.Dispose()}
    try{if(Test-Path -LiteralPath $path){$backup=Join-Path $dir ('.analytics-'+[guid]::NewGuid().ToString('N')+'.bak');[IO.File]::Replace($temp,$path,$backup);Remove-Item -LiteralPath $backup -Force}else{[IO.File]::Move($temp,$path)}}finally{if(Test-Path -LiteralPath $temp){Remove-Item -LiteralPath $temp -Force}}
    return Read-AnalyticsSettings $ProductsRoot
}
