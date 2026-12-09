function Resolve-HubRobustBase {
    param([object]$Payload,[string]$ProductsRoot)
    $id=[string]$Payload.id_tarefa;$delivery=[string]$Payload.id_entrega;$attempt=0
    if($id -cnotmatch '^tarefa-[a-f0-9]{32}$' -or $delivery -cnotmatch '^delivery-[a-zA-Z0-9-]{1,100}$' -or -not [int]::TryParse([string]$Payload.tentativa,[ref]$attempt) -or $attempt -lt 1 -or $attempt -gt 999){throw 'Identificação da prévia inválida.'}
    $result=Get-HubAgentTaskResponse -Payload @{id_tarefa=$id;tentativa=$attempt} -ProductsRoot $ProductsRoot
    if($result.solicitacao.tipo -cne 'presell_robusta_mvp' -or $result.solicitacao.id_entrega -cne $delivery -or $result.resposta.situacao -ceq 'bloqueada' -or $null -eq $result.preview){throw 'A prévia não corresponde à entrega.'}
    $root=Get-CanonicalExistingPath $ProductsRoot;$taskRoot=Get-HubAgentTaskRoot $ProductsRoot;$task=Get-CanonicalExistingPath (Join-Path $taskRoot $id)
    $attemptName='tentativa-{0:D2}' -f $attempt;$prefix=$attemptName+'/arquivos/'
    $destinationRoot=Join-Path $root 'bases-robustas';$versionFolder=Join-Path $destinationRoot ($id+'-'+$attemptName);$base=Join-Path $versionFolder 'base'
    foreach($folder in @($destinationRoot,$versionFolder)){
        if(-not (Test-Path -LiteralPath $folder)){[IO.Directory]::CreateDirectory($folder)|Out-Null}
        $entry=Get-Item -LiteralPath $folder -Force;if(-not $entry.PSIsContainer -or ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0 -or -not (Test-PathWithinDirectory -Path (Get-CanonicalExistingPath $folder) -Directory $root)){throw 'Pasta da base inválida.'}
    }
    $files=[System.Collections.Generic.List[object]]::new();$names=[Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
    foreach($asset in $result.resposta.arquivos){$rel=[string]$asset.caminho;if(-not $rel.StartsWith($prefix,[StringComparison]::Ordinal)){throw 'Arquivo fora da tentativa.'};$name=$rel.Substring($prefix.Length);if($name.Contains('/') -or -not $names.Add($name)){throw 'A prévia contém caminhos incompatíveis ou repetidos.'};$src=Join-Path $task ($rel.Replace('/',[IO.Path]::DirectorySeparatorChar));$files.Add([pscustomobject]@{name=$name;source=$src;hash=(Get-FileHash -LiteralPath $src -Algorithm SHA256).Hash})}
    if(-not $names.Contains('index.html')){throw 'A prévia não contém index.html.'}
    if(Test-Path -LiteralPath $base){
        $item=Get-Item -LiteralPath $base -Force;if(-not $item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0){throw 'Base existente inválida.'}
        $existing=@(Get-ChildItem -LiteralPath $base -File -Force);if($existing.Count -ne $files.Count -or @(Get-ChildItem -LiteralPath $base -Directory -Force).Count){throw 'A base existente foi alterada; ela será preservada.'}
        foreach($file in $files){$path=Join-Path $base $file.name;if(-not (Test-Path -LiteralPath $path -PathType Leaf) -or (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash -cne $file.hash){throw 'A base existente foi alterada; ela será preservada.'}}
    }else{
        $stage=Join-Path $versionFolder ('.base-'+[guid]::NewGuid().ToString('N').Substring(0,8));[IO.Directory]::CreateDirectory($stage)|Out-Null
        foreach($file in $files){$dest=Join-Path $stage $file.name;[IO.File]::Copy($file.source,$dest,$false);if((Get-FileHash -LiteralPath $dest -Algorithm SHA256).Hash -cne $file.hash){throw 'Arquivo da prévia mudou durante a cópia.'}}
        [IO.Directory]::Move($stage,$base)
    }
    $fingerprint=Get-AgentPreparedFingerprint -Directory $base -ProductsRoot $ProductsRoot
    return @{ready=$true;id_tarefa=$id;id_entrega=$delivery;tentativa=$attempt;sourceDirectory=$base;fingerprint=$fingerprint}
}


function Test-HubRobustBaseReadOnly {
    param([object]$Payload,[string]$ProductsRoot)
    $id=[string]$Payload.id_tarefa; $delivery=[string]$Payload.id_entrega; $attempt=0; $expected=[string]$Payload.fingerprint
    if($id -cnotmatch '^tarefa-[a-f0-9]{32}$' -or $delivery -cnotmatch '^delivery-[a-zA-Z0-9-]{1,100}$' -or -not [int]::TryParse([string]$Payload.tentativa,[ref]$attempt) -or $attempt -lt 1 -or $attempt -gt 999 -or $expected -cnotmatch '^[A-Fa-f0-9]{64}$'){return @{status='invalid'}}
    $root=Get-CanonicalExistingPath $ProductsRoot
    $taskRoot=Join-Path $root 'troca-hub-agentes'
    if(-not (Test-Path -LiteralPath $taskRoot -PathType Container)){return @{status='unavailable'}}
    $selected=Get-HubAgentTaskResponse -Payload @{id_tarefa=$id;tentativa=$attempt} -ProductsRoot $root
    if($selected.solicitacao.tipo -cne 'presell_robusta_mvp' -or $selected.solicitacao.id_entrega -cne $delivery){return @{status='invalid'}}
    if([int]$selected.resposta.tentativa -ne $attempt -or $selected.resposta.situacao -ceq 'bloqueada' -or $null -eq $selected.preview){return @{status='invalid'}}
    $latestAttempt=$null
    try { $latest=Get-HubAgentTaskResponse -Payload @{id_tarefa=$id} -ProductsRoot $root; $latestAttempt=[int]$latest.resposta.tentativa } catch { }
    $attemptName='tentativa-{0:D2}' -f $attempt
    $base=Join-Path (Join-Path (Join-Path $root 'bases-robustas') ($id+'-'+$attemptName)) 'base'
    foreach($folder in @((Join-Path $root 'bases-robustas'),(Split-Path -Parent $base),$base)){
        if(-not (Test-Path -LiteralPath $folder -PathType Container)){return @{status='changed'}}
        $item=Get-Item -LiteralPath $folder -Force
        if(($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0 -or -not (Test-PathWithinDirectory -Path (Get-CanonicalExistingPath $folder) -Directory $root)){return @{status='invalid'}}
    }
    $actual=Get-AgentPreparedFingerprint -Directory $base -ProductsRoot $root
    if($actual -ine $expected){return @{status='changed'}}
    $files=@(Get-ChildItem -LiteralPath $base -Force)
    $assets=@($selected.resposta.arquivos)
    if($files.Count -ne $assets.Count -or @($files|Where-Object {$_.PSIsContainer}).Count){return @{status='changed'}}
    $prefix=$attemptName+'/arquivos/'; $names=[Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
    $task=Join-Path $taskRoot $id
    foreach($asset in $assets){
        $rel=[string]$asset.caminho
        if(-not $rel.StartsWith($prefix,[StringComparison]::Ordinal)){return @{status='invalid'}}
        $name=$rel.Substring($prefix.Length)
        if($name.Contains('/') -or -not $names.Add($name)){return @{status='invalid'}}
        $original=Join-Path $task ($rel.Replace('/',[IO.Path]::DirectorySeparatorChar)); $copy=Join-Path $base $name
        if(-not (Test-Path -LiteralPath $copy -PathType Leaf) -or (Get-FileHash -LiteralPath $original -Algorithm SHA256).Hash -cne (Get-FileHash -LiteralPath $copy -Algorithm SHA256).Hash){return @{status='changed'}}
    }
    if(-not $names.Contains('index.html')){return @{status='invalid'}}
    return @{status='verified';checkedAtUtc=[DateTimeOffset]::UtcNow.ToString('o');approvedAttempt=$attempt;latestAttempt=$latestAttempt;newerAttempt=($null -ne $latestAttempt -and $latestAttempt -gt $attempt)}
}
