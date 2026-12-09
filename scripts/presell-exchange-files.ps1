# Local immutable exchange files. The Hub provides path-validation helpers.
. (Join-Path $PSScriptRoot 'clarity-settings.ps1')
. (Join-Path $PSScriptRoot 'analytics-settings.ps1')
function Get-FdpRequestDirectory {
    param([string]$ProductsRoot,[string]$DeliveryId,[string]$ExchangeId,[bool]$Create)
    if($DeliveryId -cnotmatch '^delivery-[A-Za-z0-9-]{1,100}$' -or $ExchangeId -cnotmatch '^[a-f0-9]{32}$'){throw 'Identificação FDP inválida.'}
    $root=Get-CanonicalExistingPath $ProductsRoot;$path=$root
    foreach($segment in @('fdp','presell',$DeliveryId,('request-'+$ExchangeId))){
        $path=Join-Path $path $segment
        if($Create -and -not (Test-Path -LiteralPath $path)){[IO.Directory]::CreateDirectory($path)|Out-Null}
        if(-not (Test-Path -LiteralPath $path -PathType Container)){throw 'Pasta FDP não encontrada.'}
        $item=Get-Item -LiteralPath $path -Force
        if(($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0){throw 'Pasta FDP não pode ser um link.'}
        $path=Get-CanonicalExistingPath $path
        if(-not (Test-PathWithinDirectory -Path $path -Directory $root)){throw 'Pasta FDP fora da raiz.'}
    }
    return $path
}
function Get-PresellExchangeDirectory {
    param([string]$ProductsRoot, [string]$DeliveryId, [bool]$Create)
    if ($DeliveryId -cnotmatch '^delivery-[A-Za-z0-9-]{1,100}$') { throw 'Entrega inválida.' }
    $root=Get-CanonicalExistingPath $ProductsRoot
    $parent=Join-Path $root 'troca-presell'
    if ($Create -and -not (Test-Path -LiteralPath $parent)) { [IO.Directory]::CreateDirectory($parent)|Out-Null }
    if (-not (Test-Path -LiteralPath $parent -PathType Container)) { throw 'Pasta de troca não encontrada.' }
    $item=Get-Item -LiteralPath $parent -Force
    if (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { throw 'Pasta de troca não pode ser um link.' }
    $parent=Get-CanonicalExistingPath $parent
    if (-not (Test-PathWithinDirectory -Path $parent -Directory $root)) { throw 'Pasta de troca fora da raiz.' }
    $folder=Join-Path $parent $DeliveryId
    if ($Create -and -not (Test-Path -LiteralPath $folder)) { [IO.Directory]::CreateDirectory($folder)|Out-Null }
    if (-not (Test-Path -LiteralPath $folder -PathType Container)) { throw 'Entrega sem pasta de troca.' }
    $item=Get-Item -LiteralPath $folder -Force
    if (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { throw 'Pasta da entrega não pode ser um link.' }
    $folder=Get-CanonicalExistingPath $folder
    if (-not (Test-PathWithinDirectory -Path $folder -Directory $parent)) { throw 'Pasta da entrega fora da raiz.' }
    return $folder
}
function Save-PresellExchangeContext {
    param([object]$Snapshot,[string]$ProductsRoot)
    $delivery=[string]$Snapshot.deliveryId
    if ($Snapshot.schemaVersion -ne 1 -or -not [string]$Snapshot.product -or @($Snapshot.targets).Count -lt 1 -or @($Snapshot.targets).Count -gt 50) { throw 'Contexto de preparação inválido.' }
    # Capture server-owned global settings without modifying the caller's snapshot.
    $settings=Read-ClaritySettings $ProductsRoot
    $Snapshot=($Snapshot | ConvertTo-Json -Depth 20 | ConvertFrom-Json)
    $Snapshot | Add-Member -NotePropertyName clarity -NotePropertyValue ([PSCustomObject]@{enabled=[bool]$settings.enabled;projectId=[string]$settings.projectId}) -Force
    $analyticsSettings=Read-AnalyticsSettings $ProductsRoot
    $Snapshot | Add-Member -NotePropertyName analytics -NotePropertyValue ([PSCustomObject]@{enabled=[bool]$analyticsSettings.enabled;measurementId=[string]$analyticsSettings.measurementId}) -Force
    $Snapshot | Add-Member -NotePropertyName instructions -NotePropertyValue @(@($Snapshot.instructions) + 'Google Analytics: o Hub inclui a tag na preparação das novas páginas quando estiver ativada. Não adicione outra tag.') -Force
    $Snapshot | Add-Member -NotePropertyName instructions -NotePropertyValue @(@($Snapshot.instructions) + 'Microsoft Clarity: use a configuracao em dados.clarity; o Hub inclui automaticamente a tag na preparacao. Nao adicione outra tag. Se a configuracao global mudar, gere uma nova Request.') -Force
    $folder=Get-PresellExchangeDirectory $ProductsRoot $delivery $true
    $id=[guid]::NewGuid().ToString('N')
    $created=[DateTime]::UtcNow.ToString('o')
    $fdp=Get-FdpRequestDirectory $ProductsRoot $delivery $id $true
    $requestPath=Join-Path $fdp 'request.json'
    $request=[ordered]@{protocolo='FDP';versao=1;id_request=$id;id_entrega=$delivery;tipo='presell';criado_em=$created;instrucoes=@($Snapshot.instructions);dados=$Snapshot}
    $requestBytes=[Text.UTF8Encoding]::new($false).GetBytes(($request|ConvertTo-Json -Depth 20))
    $requestFile=[IO.File]::Open($requestPath,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
    try{$requestFile.Write($requestBytes,0,$requestBytes.Length)}finally{$requestFile.Dispose()}
    $document=[ordered]@{schemaVersion=1; exchangeId=$id; createdAtUtc=$created; snapshot=$Snapshot; fdpRequestPath=$requestPath}
    $path=Join-Path $folder ('contexto-'+$id+'.json')
    $bytes=[Text.UTF8Encoding]::new($false).GetBytes(($document|ConvertTo-Json -Depth 20))
    if ($bytes.Length -gt 200000) { throw 'Contexto excede o limite.' }
    $out=[IO.File]::Open($path,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
    try {$out.Write($bytes,0,$bytes.Length)} finally {$out.Dispose()}
    return @{ready=$true;exchangeId=$id;path=$path;directory=$folder;fdpRequestPath=$requestPath;createdAtUtc=$created}
}
function Read-PresellExchangeResult {
    param([string]$ProductsRoot,[string]$DeliveryId,[string]$ExchangeId)
    if ($ExchangeId -cnotmatch '^[a-f0-9]{32}$') { throw 'Identificador de troca inválido.' }
    $folder=Get-PresellExchangeDirectory $ProductsRoot $DeliveryId $false
    $fdpPath=$null
    try{$fdpPath=Get-FdpRequestDirectory $ProductsRoot $DeliveryId $ExchangeId $false}catch{}
    if($fdpPath){
        $responses=@(Get-ChildItem -LiteralPath $fdpPath -Directory | Where-Object {$_.Name -cmatch '^resposta-[0-9]{2,3}$' -and ($_.Attributes -band [IO.FileAttributes]::ReparsePoint) -eq 0} | Sort-Object { [int]$_.Name.Substring(9) } -Descending)
        foreach($entry in $responses){
            $responsePath=Join-Path $entry.FullName 'response.json';if(-not(Test-Path -LiteralPath $responsePath -PathType Leaf)){continue}
            $responseItem=Get-Item -LiteralPath $responsePath -Force;if(($responseItem.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0 -or $responseItem.Length -gt 200000){throw 'Response FDP inválido.'}
            $response=Get-Content -LiteralPath $responsePath -Raw -Encoding UTF8|ConvertFrom-Json
            if($response.protocolo -cne 'FDP' -or $response.versao -ne 1 -or [string]$response.id_request -cne $ExchangeId -or $response.numero -ne [int]$entry.Name.Substring(9) -or $response.situacao -cnotin @('concluida','parcial','bloqueada')){throw 'Response FDP não corresponde ao request.'}
            if($response.situacao -cne 'concluida'){return @{ready=$true;schemaVersion=1;deliveryId=$DeliveryId;exchangeId=$ExchangeId;fdpNumero=[int]$response.numero;situacao=[string]$response.situacao;resumo=[string]$response.resumo;pendencias=@($response.pendencias);pages=@()}}
            return @{ready=$true;schemaVersion=1;deliveryId=$DeliveryId;exchangeId=$ExchangeId;fdpNumero=[int]$response.numero;situacao='concluida';resumo=[string]$response.resumo;pendencias=@($response.pendencias);verificacao=$response.verificacao;sourceDirectory=[string]$response.pagina_base;pages=@($response.paginas)}
        }
    }
    $path=Join-Path $folder ('resultado-'+$ExchangeId+'.json')
    $item=Get-Item -LiteralPath $path -Force -ErrorAction Stop
    if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0 -or $item.Length -lt 2 -or $item.Length -gt 200000) { throw 'Arquivo de resultado inválido.' }
    $result=Get-Content -LiteralPath $path -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($result.schemaVersion -ne 1 -or [string]$result.deliveryId -cne $DeliveryId -or [string]$result.exchangeId -cne $ExchangeId) { throw 'Resultado não corresponde à entrega.' }
    return $result
}
function Test-PresellExchangePages {
    param([object]$Payload,[string]$ProductsRoot)
    $snapshot=$Payload.snapshot; $pages=@($Payload.pages); $targets=@($snapshot.targets)
    if ($pages.Count -lt 1 -or $pages.Count -gt 50 -or $pages.Count -ne $targets.Count) { throw 'Quantidade de páginas inválida.' }
    for($i=0;$i -lt $pages.Count;$i++) {
        $p=$pages[$i]; $t=$targets[$i]
        if ([string]$p.accountId -cne [string]$t.accountId -or [string]$p.publicUrl -cne [string]$t.publicUrl -or [string]$p.hpanelDomain -cne [string]$t.hpanelDomain -or [string]$p.productKey -cne [string]$t.productKey -or [string]$p.fingerprint -cnotmatch '^[0-9A-F]{64}$') { throw 'Página não corresponde à conta da entrega.' }
        if ((Get-AgentPreparedFingerprint -Directory ([string]$p.sourceDirectory) -ProductsRoot $ProductsRoot) -cne [string]$p.fingerprint) { throw 'A página mudou desde a preparação.' }
        $html=[IO.File]::ReadAllText((Join-Path ([string]$p.sourceDirectory) 'index.html'),[Text.Encoding]::UTF8)
        $decoded=[Net.WebUtility]::HtmlDecode($html)
        $link=[regex]::Escape([string]$snapshot.affiliateUrl)
        if ([string]::IsNullOrWhiteSpace([string]$snapshot.affiliateUrl) -or $decoded -notmatch ('(?i)<a\b[^>]*\bhref\s*=\s*["'']'+$link+'["'']')) { throw 'Link de afiliado não encontrado na página.' }
        $hostName=([uri][string]$p.publicUrl).Host
        $track=[regex]::Matches($decoded,'<script\b[^>]*>','IgnoreCase') | Where-Object { $_.Value -match '(?i)\bsrc\s*=\s*["'']https://track[.]travenzo[.]shop/track[.]js["'']' -and $_.Value -match ('(?i)\bdata-presell-host\s*=\s*["'']'+[regex]::Escape($hostName)+'["'']') -and $_.Value -match ('(?i)\bdata-product-key\s*=\s*["'']'+[regex]::Escape([string]$t.productKey)+'["'']') }
        if (@($track).Count -ne 1) { throw 'Tracking da página não corresponde ao destino.' }
    }
}
