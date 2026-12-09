function Get-HubAgentTaskRoot {
    param([string]$ProductsRoot)
    $root=Get-CanonicalExistingPath $ProductsRoot
    $path=Join-Path $root 'troca-hub-agentes'
    if(-not (Test-Path -LiteralPath $path)){[IO.Directory]::CreateDirectory($path)|Out-Null}
    $entry=Get-Item -LiteralPath $path -Force
    if(($entry.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0){throw 'Pasta de tarefas não pode ser um link.'}
    $physical=Get-CanonicalExistingPath $path
    if(-not (Test-PathWithinDirectory -Path $physical -Directory $root)){throw 'Pasta de tarefas fora da raiz.'}
    return $physical
}
function New-HubAgentTask {
    param([object]$Payload,[string]$ProductsRoot)
    $type=[string]$Payload.tipo; $instructions=[string]$Payload.instrucoes; $delivery=[string]$Payload.id_entrega
    if($type -cnotmatch '^[a-zA-Z0-9_-]{1,100}$' -or [string]::IsNullOrWhiteSpace($instructions) -or $instructions.Length -gt 10000 -or ($delivery -and $delivery -cnotmatch '^[a-zA-Z0-9_-]{1,100}$') -or $null -eq $Payload.dados){throw 'Solicitação inválida.'}
    $root=Get-HubAgentTaskRoot $ProductsRoot;$id='tarefa-'+[guid]::NewGuid().ToString('N');$folder=Join-Path $root $id
    [IO.Directory]::CreateDirectory($folder)|Out-Null
    $doc=[ordered]@{versao=1;id_tarefa=$id;tipo=$type;id_entrega=$delivery;criada_em=[DateTime]::UtcNow.ToString('o');instrucoes=$instructions;dados=$Payload.dados}
    $bytes=[Text.UTF8Encoding]::new($false).GetBytes(($doc|ConvertTo-Json -Depth 20))
    if($bytes.Length -gt 200000){throw 'Solicitação muito grande.'}
    $path=Join-Path $folder 'solicitacao.json';$stream=[IO.File]::Open($path,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
    try{$stream.Write($bytes,0,$bytes.Length)}finally{$stream.Dispose()}
    return @{ready=$true;solicitacao=$doc;caminho=$path}
}
function Get-HubAgentTaskResponse {
    param([object]$Payload,[string]$ProductsRoot)
    $id=[string]$Payload.id_tarefa;$n=0
    if($id -cnotmatch '^tarefa-[a-f0-9]{32}$'){throw 'Tarefa inválida.'}
    $latest=$null -eq $Payload.tentativa
    if(-not $latest -and (-not [int]::TryParse([string]$Payload.tentativa,[ref]$n) -or $n -lt 1 -or $n -gt 999)){throw 'Tentativa inválida.'}
    $root=Get-HubAgentTaskRoot $ProductsRoot;$task=Join-Path $root $id
    $taskItem=Get-Item -LiteralPath $task -Force
    if(-not $taskItem.PSIsContainer -or ($taskItem.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0){throw 'Pasta da tarefa inválida.'}
    $task=Get-CanonicalExistingPath $task
    if(-not (Test-PathWithinDirectory -Path $task -Directory $root)){throw 'Tarefa fora da raiz.'}
    if($latest){
        $candidates=@(Get-ChildItem -LiteralPath $task -Directory -Force | Where-Object { $_.Name -cmatch '^tentativa-(\d{2,3})$' -and ($_.Attributes -band [IO.FileAttributes]::ReparsePoint) -eq 0 -and (Test-Path -LiteralPath (Join-Path $_.FullName 'resposta.json') -PathType Leaf) } | ForEach-Object { [int]($_.Name -replace '^tentativa-','') } | Where-Object { $_ -ge 1 -and $_ -le 999 } | Sort-Object -Descending)
        if(-not $candidates.Count){throw 'Nenhuma Response disponível para esta Request.'}
        $n=$candidates[0]
    }
    $request=Get-Content -LiteralPath (Join-Path $task 'solicitacao.json') -Raw -Encoding UTF8 | ConvertFrom-Json
    $attempt='tentativa-{0:D2}' -f $n;$folder=Join-Path $task $attempt;$folderItem=Get-Item -LiteralPath $folder -Force
    if(-not $folderItem.PSIsContainer -or ($folderItem.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0){throw 'Pasta da tentativa inválida.'}
    $folder=Get-CanonicalExistingPath $folder
    if(-not (Test-PathWithinDirectory -Path $folder -Directory $task)){throw 'Tentativa fora da tarefa.'}
    $file=Get-Item -LiteralPath (Join-Path $folder 'resposta.json') -Force
    if($file.PSIsContainer -or ($file.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0 -or $file.Length -gt 200000){throw 'Resposta inválida.'}
    $response=Get-Content -LiteralPath $file.FullName -Raw -Encoding UTF8 | ConvertFrom-Json
    $date=[DateTimeOffset]::MinValue
    if($response.versao -ne 1 -or [string]$response.id_tarefa -cne $id -or $response.tentativa -ne $n -or $response.situacao -cnotin @('concluida','parcial','bloqueada') -or [string]::IsNullOrWhiteSpace([string]$response.resumo) -or -not (($response.respondida_em -is [DateTime]) -or [DateTimeOffset]::TryParse([string]$response.respondida_em,[ref]$date)) -or $response.arquivos -isnot [array] -or $response.pendencias -isnot [array] -or @($response.pendencias|Where-Object {$_ -isnot [string]}).Count){throw 'Resposta não corresponde à tarefa.'}
    foreach($asset in @($response.arquivos)){
        if([string]$asset.tipo -cnotmatch '^[a-zA-Z0-9_-]{1,100}$'){throw 'Tipo de arquivo inválido.'}
        $relative=[string]$asset.caminho;$prefix=$attempt+'/arquivos/'
        if(-not $relative.StartsWith($prefix,[StringComparison]::Ordinal) -or $relative -match '(^|/)\.\.?(/|$)|[\\:*?"<>|]'){throw 'Caminho de resultado inválido.'}
        $assetRoot=Get-Item -LiteralPath (Join-Path $folder 'arquivos') -Force
        if(-not $assetRoot.PSIsContainer -or ($assetRoot.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0){throw 'Pasta de arquivos inválida.'}
        $assetPhysical=Get-CanonicalExistingPath $assetRoot.FullName
        if(-not (Test-PathWithinDirectory -Path $assetPhysical -Directory $folder)){throw 'Pasta de arquivos fora da tentativa.'}
        $path=Join-Path $task ($relative.Replace('/',[IO.Path]::DirectorySeparatorChar));$entry=Get-Item -LiteralPath $path -Force
        if($entry.PSIsContainer -or ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0 -or -not (Test-PathWithinDirectory -Path (Get-CanonicalExistingPath $entry.FullName) -Directory $assetPhysical)){throw 'Arquivo fora da tentativa.'}
    }
    if([string]$request.id_tarefa -cne $id){throw 'Solicitação não corresponde à tarefa.'}
    $preview=$null
    if([string]$request.tipo -ceq 'presell_robusta_mvp') {
        $htmlFiles=@($response.arquivos | Where-Object { $_.tipo -ceq 'html' -and $_.caminho -match '(?i)\.html$' })
        if($htmlFiles.Count -eq 1){
            $htmlRel=[string]$htmlFiles[0].caminho;$htmlPath=Join-Path $task ($htmlRel.Replace('/',[IO.Path]::DirectorySeparatorChar));$htmlItem=Get-Item -LiteralPath $htmlPath -Force
            if($htmlItem.Length -gt 1500000){throw 'HTML da prévia excede o limite.'}
            $images=@{};$total=0
            foreach($asset in @($response.arquivos | Where-Object {$_.tipo -ceq 'imagem'})){
                $rel=[string]$asset.caminho;$file=Get-Item -LiteralPath (Join-Path $task ($rel.Replace('/',[IO.Path]::DirectorySeparatorChar))) -Force;$ext=$file.Extension.ToLowerInvariant();$mime=switch($ext){'.png'{'image/png'} '.jpg'{'image/jpeg'} '.jpeg'{'image/jpeg'} '.webp'{'image/webp'} '.gif'{'image/gif'} '.ico'{'image/x-icon'} default{$null}};if(-not $mime){continue};$total+=$file.Length;if($total -gt 10000000){throw 'Imagens da prévia excedem o limite.'};$images[$rel.Substring(($attempt+'/arquivos/').Length)]='data:'+$mime+';base64,'+[Convert]::ToBase64String([IO.File]::ReadAllBytes($file.FullName))
            }
            $preview=@{html=[IO.File]::ReadAllText($htmlPath,[Text.Encoding]::UTF8);images=$images;attempt=$n}
        }
    }
    return @{ready=$true;solicitacao=$request;resposta=$response;preview=$preview}
}
