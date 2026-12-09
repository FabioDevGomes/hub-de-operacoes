function Invoke-OrganicPendingExecution {
 param([string]$ProductsRoot,[object]$Payload)
 $id=[string]$Payload.deliveryId;$operation=[string]$Payload.operationId;$expected=[string]$Payload.version
 if($Payload.confirmed -ne $true -or $id -cnotmatch '^delivery-[A-Za-z0-9-]{1,100}$' -or $operation -cnotmatch '^[a-f0-9]{32}$' -or $expected -cnotmatch '^[a-f0-9]{32}$'){return @{status='blocked';message='Confirmação ou identidade inválida.'}}
 $address=Get-OrganicAddress $ProductsRoot $id;if($address.status -ne 'present'){return @{status='blocked';message='Endereço indisponível.'}}
 $a=$address.address;$account=[string]$a.account;$domain=[string]$a.domain;$slug=[string]$a.slug
 if($account -cnotmatch '^[A-Za-z0-9_-]{1,100}$' -or $domain -cnotmatch '^[a-z0-9.-]+$' -or $slug -cnotmatch '^[a-z0-9]+(?:-[a-z0-9]+)*$'){return @{status='blocked';message='Destino inválido.'}}
 $target='produtos/'+$slug;$sha=[Security.Cryptography.SHA256]::Create();try{$key=[BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes(($account+'|'+$domain+'|'+$target)))).Replace('-','').ToLowerInvariant()}finally{$sha.Dispose()}
 $root=Get-CanonicalExistingPath $ProductsRoot;$dir=Join-Path $root 'trafego-organico-envios';$item=Get-Item -LiteralPath $dir -Force -ErrorAction Stop
 if(-not $item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Histórico inseguro.'};$dir=Get-CanonicalExistingPath $dir;if(-not(Test-PathWithinDirectory -Path $dir -Directory $root)){throw 'Histórico fora da raiz.'}
 $lockPath=Join-Path $dir ('target-'+$key+'.lock');if((Test-Path -LiteralPath $lockPath) -and ((Get-Item -LiteralPath $lockPath -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Bloqueio inseguro.'}
 try{$lock=[IO.File]::Open($lockPath,[IO.FileMode]::OpenOrCreate,[IO.FileAccess]::ReadWrite,[IO.FileShare]::None)}catch [IO.IOException]{return @{status='blocked';message='Outra operação está em andamento.'}}
 try{
  $reconciliation=Get-OrganicUploadReconciliation $ProductsRoot $Payload;$version=Get-OrganicReviewVersion $ProductsRoot $id
  if($version.manifest.schema -eq 2){return @{status='blocked';message='A publicação da página modal com subpastas ainda não está disponível.'}}
  if($version.version -cne $expected -or $reconciliation.domain -cne $domain -or $reconciliation.directory -cne $target){return @{status='blocked';message='Versão ou destino mudou.'}}
  $selection=Get-OrganicPendingUploadSelection $version $reconciliation;if($selection.status -ne 'prepared'){return $selection};if(!$selection.files.Count){return @{status='blocked';message='Não há arquivos pendentes.'}}
  $marker=Get-Item -LiteralPath (Join-Path $dir ('target-'+$key+'.json')) -Force -ErrorAction Stop;if(($marker.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $marker.Length -gt 8192){throw 'Registro inseguro.'}
  $parent=[IO.File]::ReadAllText($marker.FullName,[Text.Encoding]::UTF8)|ConvertFrom-Json
  if([string]$parent.deliveryId -cne $id -or [string]$parent.version -cne $expected -or [string]$parent.account -cne $account -or [string]$parent.domain -cne $domain -or [string]$parent.directory -cne $target){return @{status='blocked';message='Histórico não corresponde ao destino.'}}
  $null=New-OrganicPendingAttempt $dir $key $parent $operation
  $plan=@{account=$account;domain=$domain;directory=$target};$results=[Collections.Generic.List[object]]::new()
  foreach($file in $selection.files){
   $now=Get-OrganicReviewVersion $ProductsRoot $id;if($now.status -ne 'present' -or $now.state -ne 'current' -or $now.version -cne $version.version -or $now.raw -cne $version.raw){return @{status='partial';results=@($results.ToArray());message='A versão mudou durante o envio.'}}
   $name=[string]$file.name;$bytes=[IO.File]::ReadAllBytes((Join-Path $version.base $name));$hash=[Security.Cryptography.SHA256]::Create();try{$actual=[BitConverter]::ToString($hash.ComputeHash($bytes)).Replace('-','')}finally{$hash.Dispose()};if($actual -ine [string]$file.sha256 -or $bytes.LongLength -ne [long]$file.bytes){return @{status='partial';results=@($results.ToArray());message='Arquivo local mudou.'}}
   try{if(-not(Test-OrganicUploadTargetAvailable $plan $name)){return @{status='partial';results=@($results.ToArray());message='Caminho ocupado; envio interrompido.'}}}catch{return @{status='partial';results=@($results.ToArray());message='Não foi possível reconferir o destino.'}}
   Write-OrganicUploadEvent $dir $operation $name 'intent'
   try{$token=Get-HostingerToken;$body=@{username=$account;domain=$domain}|ConvertTo-Json -Compress;Wait-HostingerRequestSlot;$credentials=Invoke-RestMethod -Method Post -Uri 'https://developers.hostinger.com/api/hosting/v1/files/upload-urls' -Headers @{Authorization="Bearer $token";Accept='application/json'} -ContentType 'application/json' -Body $body -TimeoutSec 30
    $request={param($method,$url,$credential,$content,$remote) Wait-HostingerRequestSlot;Invoke-HostingerTusRequest -Method $method -UploadUri $url -AuthKey ([string]$credential.auth_key) -RestAuthKey ([string]$credential.rest_auth_key) -FileSize $content.LongLength -RemotePath $remote -FileBytes $content}
    $answer=Invoke-OrganicUploadTransport @{name=$name;bytes=$bytes} $target $credentials $request;if($answer -ne 'confirmed'){throw 'Envio não confirmado.'};Write-OrganicUploadEvent $dir $operation $name 'confirmed';$results.Add(@{name=$name;status='confirmed'})
   }catch{try{Write-OrganicUploadEvent $dir $operation $name 'unknown'}catch{};$results.Add(@{name=$name;status='unknown'});return @{status='partial';results=@($results.ToArray());message='Resultado incerto; confira antes de repetir.'}}
  }
  return @{status='complete';results=@($results.ToArray());preservedCount=$selection.preservedCount;message='Envio confirmado; confira a página publicada.'}
 }finally{$lock.Dispose()}
}
