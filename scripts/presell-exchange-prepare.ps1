param([Parameter(Mandatory=$true)][string]$ContextPath,[Parameter(Mandatory=$true)][string]$SourceDirectory,[ValidateRange(1,65535)][int]$Port=8765,[ValidateRange(1,999)][int]$ResponseNumber=1,[string]$Resumo='', [string]$VerificacaoPath='')
$ErrorActionPreference='Stop'
$item=Get-Item -LiteralPath $ContextPath -Force
if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0 -or $item.Length -gt 200000 -or $item.Name -cnotmatch '^contexto-([a-f0-9]{32})[.]json$') { throw 'Arquivo de contexto inválido.' }
$id=$Matches[1]
$doc=Get-Content -LiteralPath $item.FullName -Raw -Encoding UTF8 | ConvertFrom-Json
if ($doc.schemaVersion -ne 1 -or [string]$doc.exchangeId -cne $id -or [string]$doc.snapshot.deliveryId -cnotmatch '^delivery-[A-Za-z0-9-]{1,100}$') { throw 'Contexto inválido.' }
$snapshot=$doc.snapshot
$targets=@($snapshot.targets | ForEach-Object { $u=[uri]$_.publicUrl; [ordered]@{accountId=[string]$_.accountId;accountName=[string]$_.accountName;hpanelDomain=[string]$_.hpanelDomain;hostname=$u.Host;productKey=[string]$_.productKey;platform=[string]$snapshot.platform} })
$payload=[ordered]@{deliveryId=[string]$snapshot.deliveryId;presellType=[string]$snapshot.presellType;sourceDirectory=$SourceDirectory;affiliateUrl=[string]$snapshot.affiliateUrl;framing=$snapshot.framing;targets=$targets}
if ($null -ne $snapshot.clarity) { $payload.clarity=$snapshot.clarity }
function Invoke-LocalHub($Route,$Body) {
    $bytes=[Text.Encoding]::UTF8.GetBytes(($Body|ConvertTo-Json -Depth 20 -Compress))
    return Invoke-RestMethod -Uri ('http://127.0.0.1:'+$Port+$Route) -Method Post -ContentType 'application/json' -Body $bytes
}
$isFdp=-not [string]::IsNullOrWhiteSpace([string]$doc.fdpRequestPath)
if($isFdp){$requestItem=Get-Item -LiteralPath ([string]$doc.fdpRequestPath) -Force;$productRoot=Split-Path -Parent (Split-Path -Parent $item.DirectoryName);$expected=Join-Path $productRoot ('fdp\presell\'+[string]$snapshot.deliveryId+'\request-'+$id+'\request.json');if($requestItem.FullName -ine $expected -or ($requestItem.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0){throw 'Request FDP inválido.'};$req=Get-Content -LiteralPath $requestItem.FullName -Raw -Encoding UTF8|ConvertFrom-Json;if($req.protocolo -cne 'FDP' -or $req.id_request -cne $id -or $req.id_entrega -cne $snapshot.deliveryId){throw 'Request FDP não corresponde ao contexto.'};$responseFolder=Join-Path $requestItem.DirectoryName ('resposta-{0:D2}' -f $ResponseNumber);$resultPath=Join-Path $responseFolder 'response.json'}else{$resultPath=Join-Path $item.DirectoryName ('resultado-'+$id+'.json')}
if ($isFdp -and $null -ne $req.dados.clarity) {
 if ($null -eq $snapshot.clarity -or $req.dados.clarity.enabled -isnot [bool] -or $snapshot.clarity.enabled -isnot [bool] -or $req.dados.clarity.enabled -ne $snapshot.clarity.enabled -or [string]$req.dados.clarity.projectId -cne [string]$snapshot.clarity.projectId) { throw 'A configuração Clarity do contexto difere da Request. Gere uma nova Request FDP.' }
}
if($isFdp -and $null -ne $req.dados.framing){
 $expected=$req.dados.framing;$actual=$snapshot.framing
 if($null -eq $actual -or [string]$expected.imageIdentity -cne [string]$actual.imageIdentity){throw 'A imagem do contexto difere da Request. Salve o enquadramento e envie nova Request FDP.'}
 foreach($name in @('desktopX','desktopY','desktopZoom','mobileX','mobileY','mobileZoom')){if([string]$expected.values.$name -cne [string]$actual.values.$name){throw "O enquadramento $name difere da Request. Salve o ajuste no Hub e envie nova Request FDP."}}
 foreach($device in @('desktop','mobile')){if([string]$expected.imageIdentities.$device -cne [string]$actual.imageIdentities.$device){throw 'As imagens por dispositivo diferem da Request. Envie nova Request FDP.'}}
}
if (Test-Path -LiteralPath $resultPath) { throw 'Resultado já existe e será preservado.' }
if ($isFdp -and (Test-Path -LiteralPath $responseFolder)) { $responseItem=Get-Item -LiteralPath $responseFolder -Force; if(-not $responseItem.PSIsContainer -or ($responseItem.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0){throw 'Pasta de resposta FDP inválida.'} }
$checklist=$null
if($snapshot.checklistVersion -eq 1){
 if([string]::IsNullOrWhiteSpace($VerificacaoPath)){throw 'Informe -VerificacaoPath com a lista de verificação da pré-sell.'}
 $checkItem=Get-Item -LiteralPath $VerificacaoPath -Force
 if($checkItem.PSIsContainer -or ($checkItem.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0 -or $checkItem.Length -gt 200000){throw 'Lista de verificação inválida.'}
 $checklist=Get-Content -LiteralPath $checkItem.FullName -Raw -Encoding UTF8|ConvertFrom-Json
 foreach($name in @('imagem','preenchimento','enquadramento','desktop_fechado','desktop_aberto','celular_fechado','celular_aberto','previa')){
  $entry=$checklist.$name
  if($null -eq $entry -or $entry.situacao -cne 'concluido' -or $null -eq $entry.observacao -or ([string]$entry.observacao).Length -gt 1000){throw "Verificação ausente ou pendente: $name. Registre Response parcial se necessário."}
 }
}
$plan=Invoke-LocalHub '/api/presell/agent-preflight' $payload
if (-not $plan.ready -or ($snapshot.presellType -ne 'robusta' -and -not $plan.framingChecked) -or -not $plan.affiliateLinkChecked) { throw 'A página não passou na análise do Hub.' }
$payload.fingerprint=$plan.fingerprint; $payload.confirmed=$true
$prepared=Invoke-LocalHub '/api/presell/agent-prepare' $payload
if (-not $prepared.ready -or @($prepared.pages).Count -ne $targets.Count) { throw ('Preparação incompleta: '+[string]$prepared.error) }
$pages=@(for($i=0;$i -lt $targets.Count;$i++) { $page=$prepared.pages[$i];$page | Add-Member -NotePropertyName productKey -NotePropertyValue $targets[$i].productKey -Force; $page })
$reviewNote=if($plan.derivativeProof.framingRequiresReview){'Imagem aprovada para prévia; revise o enquadramento em computador e celular.'}else{'Pré-sell preparada para revisão.'}
if (-not [string]::IsNullOrWhiteSpace($Resumo)) { $reviewNote=$Resumo.Trim() }
$output=if($isFdp){[ordered]@{protocolo='FDP';versao=1;id_request=$id;numero=$ResponseNumber;situacao='concluida';respondido_em=[DateTime]::UtcNow.ToString('o');resumo=$reviewNote;pagina_base=$plan.source;paginas=$pages;pendencias=@()}}else{[ordered]@{schemaVersion=1;deliveryId=[string]$snapshot.deliveryId;exchangeId=$id;pages=$pages}}
if($isFdp -and $null -ne $checklist){$output.verificacao=$checklist}
$bytes=[Text.UTF8Encoding]::new($false).GetBytes(($output|ConvertTo-Json -Depth 20))
if($isFdp){[IO.Directory]::CreateDirectory($responseFolder)|Out-Null}
$stream=[IO.File]::Open($resultPath,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
try{$stream.Write($bytes,0,$bytes.Length)}finally{$stream.Dispose()}
Write-Output "Páginas preparadas. Resultado: $resultPath"
