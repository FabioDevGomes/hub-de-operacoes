function Test-OrganicUploadTargetAvailable {
 param([object]$Plan,[string]$Name)
 $token=Get-HostingerToken;$parent=''
 foreach($part in @('produtos',([string]$Plan.directory).Split('/')[1])){
  $path=if($parent){$parent+'/'+$part}else{$part}
  $found=@(Get-OrganicRemoteDirectory $token $Plan.account $Plan.domain $parent|Where-Object {$_.path -ieq $path})
  if(!$found.Count){return $true}
  if($found.Count -ne 1 -or $found[0].path -cne $path -or $found[0].type -notin @('directory','dir')){return $false}
  $parent=$path
 }
 $target=$parent+'/'+$Name
 return @((Get-OrganicRemoteDirectory $token $Plan.account $Plan.domain $parent)|Where-Object {$_.path -ieq $target}).Count -eq 0
}
function Invoke-OrganicPreparedExecution {
 param([string]$ProductsRoot,[object]$Payload,[object]$Plan)
 $id=[string]$Payload.deliveryId;$operation=[string]$Payload.operationId
 if($operation -cnotmatch '^[a-f0-9]{32}$' -or $id -cnotmatch '^delivery-[A-Za-z0-9-]{1,100}$' -or $Plan.status -ne 'prepared'){throw 'Operação inválida.'}
 $root=Get-CanonicalExistingPath $ProductsRoot;$dir=Join-Path $root 'trafego-organico-envios'
 if(-not(Test-Path -LiteralPath $dir)){[IO.Directory]::CreateDirectory($dir)|Out-Null};$item=Get-Item -LiteralPath $dir -Force
 if(-not $item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Histórico inseguro.'};$dir=Get-CanonicalExistingPath $dir;if(-not(Test-PathWithinDirectory -Path $dir -Directory $root)){throw 'Histórico fora da raiz.'}
 $targetKey=([string]$Plan.account+'|'+[string]$Plan.domain+'|'+[string]$Plan.directory);$sha=[Security.Cryptography.SHA256]::Create();try{$key=[BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($targetKey))).Replace('-','').ToLowerInvariant()}finally{$sha.Dispose()}
 $lockPath=Join-Path $dir ('target-'+$key+'.lock');if((Test-Path -LiteralPath $lockPath) -and ((Get-Item -LiteralPath $lockPath -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Bloqueio inseguro.'}
 try{$lock=[IO.File]::Open($lockPath,[IO.FileMode]::OpenOrCreate,[IO.FileAccess]::ReadWrite,[IO.FileShare]::None)}catch [IO.IOException]{return @{status='blocked';message='Outra operação está em andamento.'}}
 try{
  $marker=Join-Path $dir ('target-'+$key+'.json');if(Test-Path -LiteralPath $marker){return @{status='blocked';message='Existe tentativa anterior para o destino; confira o histórico antes de repetir.'}}
  $fresh=Get-OrganicUploadPlan $ProductsRoot $Payload;if($fresh.status -ne 'prepared' -or $fresh.version -cne $Plan.version -or $fresh.domain -cne $Plan.domain -or $fresh.account -cne $Plan.account -or $fresh.directory -cne $Plan.directory -or $fresh.rootDirectory -cne $Plan.rootDirectory){return @{status='blocked';message='A versão ou o destino mudou.'}}
  $version=Get-OrganicReviewVersion $ProductsRoot $id;if($version.manifest.schema -eq 2){return @{status='blocked';message='A publicação da página modal com subpastas ainda não está disponível.'}};if($version.status -ne 'present' -or $version.state -ne 'current' -or $version.version -cne $Plan.version){return @{status='blocked';message='Versão não confirmada.'}}
  $claimPath=Join-Path $dir ('operation-'+$operation+'.claim');try{$claim=[IO.File]::Open($claimPath,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)}catch [IO.IOException]{return @{status='blocked';message='Identificador de operação já usado; confira o histórico.'}};try{$claim.Flush($true)}finally{$claim.Dispose()}
  $metadata=@{schema=1;operationId=$operation;deliveryId=$id;version=$Plan.version;domain=$Plan.domain;account=$Plan.account;directory=$Plan.directory;startedAt=[DateTimeOffset]::UtcNow.ToString('o')};$bytes=[Text.UTF8Encoding]::new($false).GetBytes(($metadata|ConvertTo-Json -Compress));$stream=[IO.File]::Open($marker,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None);try{$stream.Write($bytes,0,$bytes.Length);$stream.Flush($true)}finally{$stream.Dispose()}
  $files=@($version.manifest.files|Where-Object {$_.name -cne 'index.html'})+@($version.manifest.files|Where-Object {$_.name -ceq 'index.html'});$results=[Collections.Generic.List[object]]::new()
  foreach($file in $files){
   $now=Get-OrganicReviewVersion $ProductsRoot $id;if($now.status -ne 'present' -or $now.state -ne 'current' -or $now.version -cne $version.version -or $now.raw -cne $version.raw){return @{status='partial';operationId=$operation;results=@($results.ToArray());message='A versão mudou durante o envio.'}}
   $name=[string]$file.name;$path=Join-Path $version.base $name;$fileBytes=[IO.File]::ReadAllBytes($path);$hash=[Security.Cryptography.SHA256]::Create();try{$actual=[BitConverter]::ToString($hash.ComputeHash($fileBytes)).Replace('-','')}finally{$hash.Dispose()};if($actual -ine [string]$file.sha256 -or $fileBytes.LongLength -ne [long]$file.bytes){return @{status='partial';operationId=$operation;results=@($results.ToArray());message='Arquivo local mudou.'}}
   try {if(-not (Test-OrganicUploadTargetAvailable $Plan $name)){return @{status='partial';operationId=$operation;results=@($results.ToArray());message='Um arquivo ou pasta surgiu no destino; envio interrompido para preservar o conteúdo existente.'}}} catch {return @{status='partial';operationId=$operation;results=@($results.ToArray());message='Não foi possível reconferir o destino; envio interrompido.'}}
   Write-OrganicUploadEvent $dir $operation $name 'intent'
   try{
    $token=Get-HostingerToken;$body=@{username=$Plan.account;domain=$Plan.domain}|ConvertTo-Json -Compress;Wait-HostingerRequestSlot;$credentials=Invoke-RestMethod -Method Post -Uri 'https://developers.hostinger.com/api/hosting/v1/files/upload-urls' -Headers @{Authorization="Bearer $token";Accept='application/json'} -ContentType 'application/json' -Body $body -TimeoutSec 30
    $request={param($method,$url,$credential,$content,$target) Wait-HostingerRequestSlot;Invoke-HostingerTusRequest -Method $method -UploadUri $url -AuthKey ([string]$credential.auth_key) -RestAuthKey ([string]$credential.rest_auth_key) -FileSize $content.LongLength -RemotePath $target -FileBytes $content}
    $answer=Invoke-OrganicUploadTransport @{name=$name;bytes=$fileBytes} $Plan.directory $credentials $request;if($answer -ne 'confirmed'){throw 'Envio não confirmado.'};Write-OrganicUploadEvent $dir $operation $name 'confirmed';$results.Add(@{name=$name;status='confirmed'})
   }catch{try{Write-OrganicUploadEvent $dir $operation $name 'unknown'}catch{};$results.Add(@{name=$name;status='unknown'});return @{status='partial';operationId=$operation;results=@($results.ToArray());message='Resultado de envio não confirmado; não repita automaticamente.'}}
  }
  return @{status='complete';operationId=$operation;results=@($results.ToArray());message='Envio confirmado; publicação e indexação ainda precisam ser verificadas.'}
 }finally{$lock.Dispose()}
}
