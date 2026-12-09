# Solicitações opcionais de normalização usam a mesma estrutura imutável do FDP.
function Save-PresellNormalizationRequest {
    param([object]$Snapshot,[string]$ProductsRoot)
    $delivery=[string]$Snapshot.deliveryId
    $devices=@($Snapshot.devices)
    if($Snapshot.schemaVersion -ne 1 -or [string]$Snapshot.purpose -cne 'normalize_image' -or [string]::IsNullOrWhiteSpace([string]$Snapshot.product) -or $devices.Count -lt 1 -or $devices.Count -gt 2 -or @($devices | Where-Object { $_ -cnotin @('desktop','mobile') }).Count -or @($devices | Select-Object -Unique).Count -ne $devices.Count){throw 'Solicitação de normalização inválida.'}
    foreach($device in @('desktop','mobile')){
        $image=$Snapshot.images.$device
        if([string]::IsNullOrWhiteSpace([string]$image.path) -or [string]$image.identity -cnotmatch '^[a-f0-9]{64}$'){throw 'Referência de imagem inválida.'}
        $item=Get-Item -LiteralPath ([string]$image.path) -Force
        if($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0 -or -not (Test-PathWithinDirectory -Path (Get-CanonicalExistingPath $item.FullName) -Directory (Get-CanonicalExistingPath $ProductsRoot)) -or (Get-FileHash -LiteralPath $item.FullName -Algorithm SHA256).Hash.ToLowerInvariant() -cne [string]$image.identity){throw 'Imagem de referência mudou ou está fora da pasta de produtos.'}
    }
    foreach($device in @('desktop','mobile')){foreach($suffix in @('X','Y','Zoom')){$name=$device+$suffix;$n=0;$min=if($suffix -eq 'Zoom'){50}elseif($suffix -eq 'X'){-100}else{0};$max=if($suffix -eq 'Zoom'){300}else{100};if(-not [int]::TryParse([string]$Snapshot.framing.$name,[ref]$n) -or $n -lt $min -or $n -gt $max){throw 'Enquadramento inválido.'}}}
    $id=[guid]::NewGuid().ToString('N');$folder=Get-FdpRequestDirectory $ProductsRoot $delivery $id $true
    $path=Join-Path $folder 'request.json';$doc=[ordered]@{protocolo='FDP';versao=1;id_request=$id;id_entrega=$delivery;tipo='normalizar_imagem';criado_em=[DateTime]::UtcNow.ToString('o');instrucoes=@($Snapshot.instructions);dados=$Snapshot}
    $bytes=[Text.UTF8Encoding]::new($false).GetBytes(($doc|ConvertTo-Json -Depth 20));$stream=[IO.File]::Open($path,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None);try{$stream.Write($bytes,0,$bytes.Length)}finally{$stream.Dispose()}
    return @{ready=$true;exchangeId=$id;fdpRequestPath=$path}
}
function Read-PresellNormalizationResponse {
    param([string]$ProductsRoot,[string]$DeliveryId,[string]$ExchangeId,[int]$ResponseNumber=0)
    $folder=Get-FdpRequestDirectory $ProductsRoot $DeliveryId $ExchangeId $false
    $requestPath=Join-Path $folder 'request.json';$request=Get-Content -LiteralPath $requestPath -Raw -Encoding UTF8|ConvertFrom-Json
    if($request.protocolo -cne 'FDP' -or $request.versao -ne 1 -or $request.tipo -cne 'normalizar_imagem' -or $request.id_request -cne $ExchangeId -or $request.id_entrega -cne $DeliveryId){throw 'Request de normalização inválido.'}
    $responses=@(Get-ChildItem -LiteralPath $folder -Directory | Where-Object {$_.Name -cmatch '^resposta-[0-9]{2,3}$' -and ($_.Attributes -band [IO.FileAttributes]::ReparsePoint) -eq 0} | Sort-Object { [int]$_.Name.Substring(9) } -Descending)
    if ($ResponseNumber -gt 0) { $responses=@($responses | Where-Object { [int]$_.Name.Substring(9) -eq $ResponseNumber }) }
    foreach($entry in $responses){
        $file=Join-Path $entry.FullName 'response.json';if(-not(Test-Path -LiteralPath $file -PathType Leaf)){continue};$item=Get-Item -LiteralPath $file -Force
        if(($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0 -or $item.Length -gt 200000){throw 'Response inválida.'}
        $response=Get-Content -LiteralPath $file -Raw -Encoding UTF8|ConvertFrom-Json
        if($response.protocolo -cne 'FDP' -or $response.versao -ne 1 -or $response.id_request -cne $ExchangeId -or $response.numero -ne [int]$entry.Name.Substring(9) -or $response.situacao -cnotin @('concluida','parcial','bloqueada')){throw 'Response não corresponde ao Request.'}
        $answer=@{ready=$true;deliveryId=$DeliveryId;exchangeId=$ExchangeId;fdpNumero=[int]$response.numero;situacao=[string]$response.situacao;resumo=[string]$response.resumo;pendencias=@($response.pendencias);images=@()}
        if($response.situacao -cne 'concluida'){return $answer}
        $devices=@($request.dados.devices);$images=@($response.imagens);if($images.Count -ne $devices.Count){throw 'A Response não contém as imagens solicitadas.'}
        $seen=@{};$result=@();foreach($image in $images){
            $device=[string]$image.dispositivo;$name=[string]$image.arquivo
            if($device -cnotin $devices -or $seen.ContainsKey($device) -or $name -cnotmatch '^imagem-(desktop|mobile|ambos)[.]png$'){throw 'Imagem da Response inválida.'};$seen[$device]=$true
            $imagePath=Join-Path $entry.FullName $name;$img=Get-Item -LiteralPath $imagePath -Force
            if($img.PSIsContainer -or ($img.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0 -or $img.Length -lt 24 -or $img.Length -gt 5MB){throw 'Imagem inválida ou maior que 5 MB.'}
            $bytes=[IO.File]::ReadAllBytes($img.FullName);if([BitConverter]::ToString($bytes,0,8) -ne '89-50-4E-47-0D-0A-1A-0A'){throw 'Imagem não é PNG.'}
            $hash=(Get-FileHash -LiteralPath $img.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
            $result+=@{device=$device;path=$img.FullName;identity=$hash;data=[Convert]::ToBase64String($bytes)}
        };$answer.images=$result;return $answer
    }
    throw 'Ainda não há Response de normalização para esta solicitação.'
}
