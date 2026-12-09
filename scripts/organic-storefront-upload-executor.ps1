function Test-OrganicStorefrontCandidateCurrent {
 param([string]$ProductsRoot,[string]$Version)
 $candidate=Get-OrganicLatestStorefrontCandidate $ProductsRoot
 if($candidate.status -ne 'present' -or $candidate.version -cne $Version){return $false}
 $config=Get-OrganicStorefrontConfig $ProductsRoot
 if($config.status -ne 'present' -or [string]$config.config.revision -cne [string]$candidate.domainRevision){return $false}
 $identity=Get-OrganicStorefrontIdentity $ProductsRoot
 $rev=if($identity.status -eq 'present'){[string]$identity.identity.revision}elseif($identity.status -eq 'missing'){''}else{return $false}
 if($null -eq $candidate.identityRevision -or $rev -cne [string]$candidate.identityRevision){return $false}
 foreach($p in @($candidate.products)){$draft=Get-OrganicDraft $ProductsRoot ([string]$p.id);$address=Get-OrganicAddress $ProductsRoot ([string]$p.id);if($draft.status -ne 'present' -or $draft.draft.storefrontSelection -cne 'included' -or [string]$draft.draft.revision -cne [string]$p.revision -or $address.status -ne 'present' -or [string]$address.address.revision -cne [string]$p.addressRevision){return $false}}
 return $true
}
function Invoke-OrganicStorefrontPreparedExecution {
 param([string]$ProductsRoot,[object]$Payload,[object]$Plan)
 if($Payload.confirmed -ne $true -or [string]$Payload.version -cne [string]$Plan.version -or [string]$Payload.operationId -cnotmatch '^[a-f0-9]{32}$'){return @{status='blocked';message='Confirme a versão antes do envio.'}}
 $validate={ $fresh=Get-OrganicStorefrontUploadPlan $ProductsRoot $Payload;return ($fresh.status -eq 'prepared' -and $fresh.version -ceq $Plan.version -and $fresh.domain -ceq $Plan.domain -and $fresh.account -ceq $Plan.account -and $fresh.rootDirectory -ceq $Plan.rootDirectory) }
 $execute={param($journalDir,$operation)
  $checkCurrent={param($version) Test-OrganicStorefrontCandidateCurrent $ProductsRoot $version}
  $readFile={param($name) $r=Read-OrganicStorefrontCandidate $ProductsRoot $Plan.version $name;return ,([byte[]]$r.bytes)}
  $free={param($name) $token=Get-HostingerToken;$entries=@(Get-OrganicRemoteDirectory $token $Plan.account $Plan.domain '');return @($entries|Where-Object {$_.path -ieq $name}).Count -eq 0}
  $journal={param($name,$state) Write-OrganicUploadEvent $journalDir $operation $name $state}
  $send={param($name,$bytes)
   $token=Get-HostingerToken;$body=@{username=$Plan.account;domain=$Plan.domain}|ConvertTo-Json -Compress;Wait-HostingerRequestSlot
   $credentials=Invoke-RestMethod -Method Post -Uri 'https://developers.hostinger.com/api/hosting/v1/files/upload-urls' -Headers @{Authorization="Bearer $token";Accept='application/json'} -ContentType 'application/json' -Body $body -TimeoutSec 30
   $request={param($method,$url,$credential,$content,$target) Wait-HostingerRequestSlot;Invoke-HostingerTusRequest -Method $method -UploadUri $url -AuthKey ([string]$credential.auth_key) -RestAuthKey ([string]$credential.rest_auth_key) -FileSize $content.LongLength -RemotePath $target -FileBytes $content}
   Invoke-OrganicStorefrontUploadTransport @{name=$name;bytes=$bytes} $credentials $request
  }
  $result=Invoke-OrganicStorefrontUploadSimulation $Plan {$Plan} $checkCurrent $readFile $free $journal $send
  $result.operationId=$operation;return $result
 }
 return Invoke-OrganicStorefrontWithJournal $ProductsRoot $Plan ([string]$Payload.operationId) $execute $validate
}
