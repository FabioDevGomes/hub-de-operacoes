function Get-CopyFdpDirectory {
    param([string]$ProductsRoot,[string]$DeliveryId,[string]$RequestId,[bool]$Create)
    if($DeliveryId -cnotmatch '^delivery-[A-Za-z0-9-]{1,100}$' -or $RequestId -cnotmatch '^[a-f0-9]{32}$'){throw 'Identificação FDP inválida.'}
    $root=Get-CanonicalExistingPath $ProductsRoot
    $path=$root
    foreach($segment in @('fdp','copy-campanha',$DeliveryId,('request-'+$RequestId))){
        $path=Join-Path $path $segment
        if($Create -and -not (Test-Path -LiteralPath $path)){[IO.Directory]::CreateDirectory($path)|Out-Null}
        $item=Get-Item -LiteralPath $path -Force -ErrorAction Stop
        if(-not $item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0){throw 'Pasta FDP inválida.'}
        $path=Get-CanonicalExistingPath $path
        if(-not (Test-PathWithinDirectory -Path $path -Directory $root)){throw 'Pasta FDP fora da raiz.'}
    }
    return $path
}

function New-CopyFdpRequest {
    param([object]$Payload,[string]$ProductsRoot)
    $delivery=[string]$Payload.id_entrega
    if($null -eq $Payload.dados -or [string]::IsNullOrWhiteSpace([string]$Payload.instrucoes)){throw 'Request incompleto.'}
    $id=[guid]::NewGuid().ToString('N')
    $doc=[ordered]@{protocolo='FDP';versao=1;tipo='copy_campanha';id_request=$id;id_entrega=$delivery;criada_em=[DateTime]::UtcNow.ToString('o');instrucoes=$Payload.instrucoes;dados=$Payload.dados}
    $bytes=[Text.UTF8Encoding]::new($false).GetBytes(($doc|ConvertTo-Json -Depth 25))
    if($bytes.Length -gt 200000){throw 'Request excede o limite.'}
    $folder=Get-CopyFdpDirectory $ProductsRoot $delivery $id $true
    $path=Join-Path $folder 'request.json'
    $stream=[IO.File]::Open($path,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
    try{$stream.Write($bytes,0,$bytes.Length)}finally{$stream.Dispose()}
    return @{id_request=$id;id_entrega=$delivery;caminho=$path}
}

function Read-CopyFdpResponse {
    param([object]$Payload,[string]$ProductsRoot)
    $delivery=[string]$Payload.id_entrega;$id=[string]$Payload.id_request
    $folder=Get-CopyFdpDirectory $ProductsRoot $delivery $id $false
    $requestItem=Get-Item -LiteralPath (Join-Path $folder 'request.json') -Force -ErrorAction Stop
    if($requestItem.PSIsContainer -or ($requestItem.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0 -or $requestItem.Length -gt 200000){throw 'Request inválido.'}
    $request=Get-Content -LiteralPath $requestItem.FullName -Raw -Encoding UTF8|ConvertFrom-Json
    if($request.protocolo -cne 'FDP' -or $request.versao -ne 1 -or $request.tipo -cne 'copy_campanha' -or $request.id_entrega -cne $delivery -or $request.id_request -cne $id){throw 'Request não corresponde à entrega.'}
    $responses=@(Get-ChildItem -LiteralPath $folder -Directory | Where-Object {$_.Name -cmatch '^resposta-[0-9]{2,3}$' -and ($_.Attributes -band [IO.FileAttributes]::ReparsePoint) -eq 0} | Sort-Object { [int]$_.Name.Substring(9) } -Descending)
    foreach($entry in $responses){
        $dir=Get-CanonicalExistingPath $entry.FullName
        if(-not (Test-PathWithinDirectory -Path $dir -Directory $folder)){throw 'Resposta fora do request.'}
        $path=Join-Path $dir 'response.json'
        if(-not (Test-Path -LiteralPath $path -PathType Leaf)){continue}
        $file=Get-Item -LiteralPath $path -Force
        if(($file.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0 -or $file.Length -gt 200000){throw 'Response inválido.'}
        $response=Get-Content -LiteralPath $path -Raw -Encoding UTF8|ConvertFrom-Json
        if($response.protocolo -cne 'FDP' -or $response.versao -ne 1 -or $response.tipo -cne 'copy_campanha' -or $response.id_request -cne $id -or $response.id_entrega -cne $delivery -or $response.numero -ne [int]$entry.Name.Substring(9)){throw 'Response não corresponde ao Request.'}
        return @{request=$request;response=$response}
    }
    throw 'Nenhuma Response FDP encontrada para este Request.'
}
