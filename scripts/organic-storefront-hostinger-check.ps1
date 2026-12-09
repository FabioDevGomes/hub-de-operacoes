function Test-OrganicStorefrontHostingerDestination {
 param([string]$ProductsRoot)
 $candidate=Get-OrganicLatestStorefrontCandidate $ProductsRoot
 if($candidate.status -ne 'present'){return @{status='unconfirmed';message='Prepare a homepage local antes de conferir o destino.'}}
 $config=Get-OrganicStorefrontConfig $ProductsRoot
 if($config.status -ne 'present' -or [string]$config.config.revision -cne [string]$candidate.domainRevision){return @{status='unconfirmed';message='O domínio mudou desde a preparação da homepage.'}}
 $identity=Get-OrganicStorefrontIdentity $ProductsRoot
 $revision=if($identity.status -eq 'present'){[string]$identity.identity.revision}elseif($identity.status -eq 'missing'){''}else{return @{status='unconfirmed';message='A configuração da vitrine não pôde ser confirmada.'}}
 if($null -eq $candidate.identityRevision -or $revision -cne [string]$candidate.identityRevision){return @{status='unconfirmed';message='A configuração da vitrine mudou ou não pôde ser confirmada.'}}
 foreach($product in @($candidate.products)){
  $draft=Get-OrganicDraft $ProductsRoot ([string]$product.id);$address=Get-OrganicAddress $ProductsRoot ([string]$product.id)
  if($draft.status -ne 'present' -or $draft.draft.storefrontSelection -cne 'included' -or [string]$draft.draft.revision -cne [string]$product.revision -or $address.status -ne 'present' -or [string]$address.address.revision -cne [string]$product.addressRevision){return @{status='unconfirmed';message='Um produto ou endereço mudou desde a preparação da homepage.'}}
 }
 $site=Confirm-OrganicHostingerSite $ProductsRoot
 if($site.status -ne 'confirmed' -or $site.domain -cne [string]$config.config.domain -or $site.account -cne [string]$config.config.account){return @{status='unconfirmed';message='Não foi possível confirmar o domínio e a conta na Hostinger.'}}
 $parent=Join-Path (Join-Path (Get-CanonicalExistingPath $ProductsRoot) 'trafego-organico-vitrines') ('version-'+$candidate.version)
 $manifest=[IO.File]::ReadAllText((Join-Path $parent 'manifest.json'),[Text.Encoding]::UTF8)|ConvertFrom-Json
 $entries=@(Get-OrganicRemoteDirectory (Get-HostingerToken) $site.account $site.domain '')
 $conflicts=[Collections.Generic.List[string]]::new()
 foreach($file in @($manifest.files)){foreach($entry in @($entries|Where-Object {$_.path -ieq [string]$file.name})){$conflicts.Add([string]$entry.path)}}
 $again=Get-OrganicLatestStorefrontCandidate $ProductsRoot;$after=Get-OrganicStorefrontConfig $ProductsRoot
 if($again.status -ne 'present' -or $again.version -cne $candidate.version -or $after.status -ne 'present' -or $after.config.revision -cne $config.config.revision){return @{status='unconfirmed';message='A homepage ou o domínio mudou durante a consulta.'}}
 $identityAfter=Get-OrganicStorefrontIdentity $ProductsRoot
 $revisionAfter=if($identityAfter.status -eq 'present'){[string]$identityAfter.identity.revision}elseif($identityAfter.status -eq 'missing'){''}else{$null}
 if($null -eq $revisionAfter -or $revisionAfter -cne $revision){return @{status='unconfirmed';message='A configuração da vitrine mudou durante a consulta.'}}
 foreach($product in @($candidate.products)){
  $draft=Get-OrganicDraft $ProductsRoot ([string]$product.id);$address=Get-OrganicAddress $ProductsRoot ([string]$product.id)
  if($draft.status -ne 'present' -or $draft.draft.storefrontSelection -cne 'included' -or [string]$draft.draft.revision -cne [string]$product.revision -or $address.status -ne 'present' -or [string]$address.address.revision -cne [string]$product.addressRevision){return @{status='unconfirmed';message='Um produto ou endereço mudou durante a consulta.'}}
 }
 return @{status=if($conflicts.Count){'conflict'}else{'clear'};version=$candidate.version;domain=$site.domain;account=$site.account;rootDirectory=$site.rootDirectory;fileCount=@($manifest.files).Count;conflicts=@($conflicts.ToArray());checkedAtUtc=[DateTimeOffset]::UtcNow.ToString('o')}
}
