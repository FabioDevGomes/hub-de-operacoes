function Get-AnalysisFdpFolder {
 param([string]$Root,[string]$Account,[string]$Id,[bool]$Create=$true)
 if($Account -cnotmatch '^\d{10}$' -or $Id -cnotmatch '^[a-f0-9]{32}$'){throw 'Identificação FDP inválida.'}
 $rootPath=Get-CanonicalExistingPath $Root;$path=$rootPath
 foreach($part in @('fdp','analise-campanha',$Account,('request-'+$Id))){$path=Join-Path $path $part;if($Create -and -not(Test-Path -LiteralPath $path)){[IO.Directory]::CreateDirectory($path)|Out-Null};$item=Get-Item -LiteralPath $path -Force -ErrorAction Stop;if(-not $item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0){throw 'Pasta FDP inválida.'};$path=Get-CanonicalExistingPath $path;if(-not(Test-PathWithinDirectory -Path $path -Directory $rootPath)){throw 'Pasta FDP fora da raiz.'}}
 return $path
}
function New-AnalysisFdpRequest {
 param([object]$Payload,[string]$ProductsRoot)
 $start=[datetime]::MinValue;$end=[datetime]::MinValue;$format='yyyy-MM-dd';$culture=[Globalization.CultureInfo]::InvariantCulture
 if([string]$Payload.accountId -cnotmatch '^\d{10}$' -or [string]::IsNullOrWhiteSpace([string]$Payload.campaignId) -or ([string]$Payload.campaignId).Length -gt 100 -or [string]::IsNullOrWhiteSpace([string]$Payload.campaignName) -or ([string]$Payload.campaignName).Length -gt 300 -or -not [datetime]::TryParseExact([string]$Payload.start,$format,$culture,[Globalization.DateTimeStyles]::None,[ref]$start) -or -not [datetime]::TryParseExact([string]$Payload.end,$format,$culture,[Globalization.DateTimeStyles]::None,[ref]$end) -or $start -gt $end){throw 'Campanha, conta ou período inválido.'}
 $id=[guid]::NewGuid().ToString('N');$created=[DateTime]::UtcNow.ToString('o');$doc=[ordered]@{protocolo='FDP';versao=1;id_request=$id;tipo='analise_campanha';criado_em=$created;instrucoes=@('Analise somente esta campanha, conta e período. Identifique fontes e limitações. Não altere campanhas nem configurações.');dados=$Payload};$bytes=[Text.UTF8Encoding]::new($false).GetBytes(($doc|ConvertTo-Json -Depth 30));if($bytes.Length -gt 200000){throw 'Request excede o limite.'};$folder=Get-AnalysisFdpFolder $ProductsRoot ([string]$Payload.accountId) $id;$path=Join-Path $folder 'request.json';$file=[IO.File]::Open($path,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None);try{$file.Write($bytes,0,$bytes.Length)}finally{$file.Dispose()};return @{id=$id;path=$path;createdAt=$created}
}
function Read-AnalysisFdpResponse {
 param([object]$Payload,[string]$ProductsRoot)
 $account=[string]$Payload.account;$id=[string]$Payload.id;$folder=Get-AnalysisFdpFolder $ProductsRoot $account $id $false
 $requestPath=Join-Path $folder 'request.json';$item=Get-Item -LiteralPath $requestPath -Force -ErrorAction Stop
 if($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0 -or $item.Length -gt 200000){throw 'Request inválido.'}
 $req=Get-Content -LiteralPath $requestPath -Raw -Encoding UTF8|ConvertFrom-Json
 if($req.protocolo -cne 'FDP' -or $req.versao -ne 1 -or $req.tipo -cne 'analise_campanha' -or $req.id_request -cne $id -or $req.dados.accountId -cne $account){throw 'Request não corresponde.'}
 $entries=@(Get-ChildItem -LiteralPath $folder -Directory | Where-Object {$_.Name -cmatch '^resposta-\d{2,3}$' -and ($_.Attributes -band [IO.FileAttributes]::ReparsePoint) -eq 0} | Sort-Object { [int]$_.Name.Substring(9) } -Descending)
 foreach($entry in $entries){
  $path=Join-Path $entry.FullName 'response.json';if(-not(Test-Path -LiteralPath $path -PathType Leaf)){continue}
  $file=Get-Item -LiteralPath $path -Force;if(($file.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0 -or $file.Length -gt 200000){throw 'Response inválida.'}
  $response=Get-Content -LiteralPath $path -Raw -Encoding UTF8|ConvertFrom-Json
  if($response.protocolo -cne 'FDP' -or $response.versao -ne 1 -or $response.id_request -cne $id -or $response.numero -ne [int]$entry.Name.Substring(9) -or $response.situacao -cnotin @('concluida','parcial','bloqueada') -or $response.campanha.campaignId -cne $req.dados.campaignId -or $response.campanha.accountId -cne $account -or $response.campanha.campaignName -cne $req.dados.campaignName -or $response.periodo.start -cne $req.dados.start -or $response.periodo.end -cne $req.dados.end){throw 'Response não corresponde ao Request.'}
  if($response.situacao -ceq 'concluida' -and ([string]::IsNullOrWhiteSpace([string]$response.conclusao) -or [string]::IsNullOrWhiteSpace([string]$response.base) -or [string]::IsNullOrWhiteSpace([string]$response.ponto_de_atencao) -or [string]::IsNullOrWhiteSpace([string]$response.relatorio))){throw 'Response incompleta.'}
  return @{request=$req;response=$response}
 }
 return @{request=$req;response=$null}
}
