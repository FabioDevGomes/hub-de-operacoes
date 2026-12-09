function Get-OrganicStorefrontDirectory {
 param([string]$ProductsRoot,[bool]$Create)
 if(-not $ProductsRoot -or -not (Test-Path -LiteralPath $ProductsRoot -PathType Container)){throw 'Pasta de produtos indisponível.'}
 $root=Get-CanonicalExistingPath $ProductsRoot
 if($root.StartsWith('\\') -or ([IO.DriveInfo]::new([IO.Path]::GetPathRoot($root))).DriveType -eq [IO.DriveType]::Network){throw 'Configuração indisponível em pasta de rede.'}
 $dir=Join-Path $root 'trafego-organico-vitrine'
 if(-not (Test-Path -LiteralPath $dir)){if(-not $Create){return $null};[IO.Directory]::CreateDirectory($dir)|Out-Null}
 $item=Get-Item -LiteralPath $dir -Force
 if(-not $item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Pasta da vitrine insegura.'}
 $dir=Get-CanonicalExistingPath $dir
 if(-not $dir.StartsWith($root.TrimEnd('\')+'\',[StringComparison]::OrdinalIgnoreCase)){throw 'Pasta da vitrine fora da raiz.'}
 return $dir
}
function Get-OrganicStorefrontRevisions {
 param([string]$Directory)
 if(-not $Directory){return @()};$results=@()
 foreach($f in @(Get-ChildItem -LiteralPath $Directory -File | Where-Object {$_.Name -cmatch '^revision-[0-9]{10}-[a-f0-9]{32}\.json$'} | Sort-Object Name)){
  if($f.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Revisão insegura.'}
  $value=[IO.File]::ReadAllText($f.FullName,[Text.Encoding]::UTF8)|ConvertFrom-Json
  if([string]$value.revision -cnotmatch '^[a-f0-9]{32}$' -or $f.Name -cnotmatch ('^revision-[0-9]{10}-'+$value.revision+'\.json$')){throw 'Revisão inválida.'};$results+=,$value
 };return $results
}
function Get-OrganicStorefrontConfig {
 param([string]$ProductsRoot)
 $dir=Get-OrganicStorefrontDirectory $ProductsRoot $false;$rows=@(Get-OrganicStorefrontRevisions $dir)
 if(!$rows.Count){return @{status='missing'}};return @{status='present';config=$rows[-1]}
}
function Save-OrganicStorefrontConfig {
 param([string]$ProductsRoot,[object]$Payload)
 $domain=[string]$Payload.domain;$account=[string]$Payload.account;$operation=[string]$Payload.operationId;$expected=[string]$Payload.expectedRevision
 if($domain -cnotmatch '^(?=.{3,253}$)[a-z0-9](?:[a-z0-9.-]*[a-z0-9])$' -or $domain.Contains('..') -or $account -cnotmatch '^[A-Za-z0-9_-]{1,100}$' -or $operation -cnotmatch '^[a-f0-9]{32}$' -or ($expected -and $expected -cnotmatch '^[a-f0-9]{32}$')){throw 'Identificação do domínio, conta ou operação inválida.'}
 $dir=Get-OrganicStorefrontDirectory $ProductsRoot $true;$lockPath=Join-Path $dir 'config.lock'
 if((Test-Path -LiteralPath $lockPath) -and ((Get-Item -LiteralPath $lockPath -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Bloqueio inseguro.'}
 $lock=[IO.File]::Open($lockPath,[IO.FileMode]::OpenOrCreate,[IO.FileAccess]::ReadWrite,[IO.FileShare]::None)
 try {
  $rows=@(Get-OrganicStorefrontRevisions $dir)
  foreach($row in $rows){if($row.operationId -ceq $operation){if($row.domain -cne $domain -or $row.account -cne $account -or $row.expectedRevision -cne $expected){throw 'Operação repetida com dados diferentes.'};return @{status='replayed';revision=$row.revision}}}
  $latest=if($rows.Count){$rows[-1]}else{$null};if(($latest -and $latest.revision -cne $expected) -or (-not $latest -and $expected)){return @{status='conflict'}}
  $sites=@((Get-HostingerSitesCache).sites);$matches=@($sites | Where-Object {([string]$_.domain).Trim().ToLowerInvariant() -ceq $domain -and ([string]$_.username).Trim() -ceq $account})
  if($matches.Count -ne 1){throw 'Domínio e conta não encontrados de forma única na lista local.'}
  $site=$matches[0];$state=([string]$site.status).Trim().ToLowerInvariant();$parent=([string]$site.parentDomain).Trim().TrimEnd('.').ToLowerInvariant();$type=([string]$site.websiteType).Trim().ToLowerInvariant()
  if($state -notin @('habilitado','enabled','active') -or $type -eq 'subdomain' -or ($parent -and $domain.EndsWith('.'+$parent))){throw 'O destino não é um domínio principal habilitado na lista local.'}
  foreach($candidate in $sites){$p=([string]$candidate.domain).Trim().TrimEnd('.').ToLowerInvariant();if($p -and $p -ne $domain -and $domain.EndsWith('.'+$p) -and ([string]$candidate.username).Trim() -ceq $account -and ([string]$candidate.websiteType).Trim().ToLowerInvariant() -ne 'subdomain'){throw 'O destino é identificado como subdomínio na lista local.'}}
  $revision=[guid]::NewGuid().ToString('N');$number=$rows.Count+1;$record=@{schema=1;revision=$revision;operationId=$operation;expectedRevision=$expected;domain=$domain;account=$account;savedAt=[DateTime]::UtcNow.ToString('o')}
  $bytes=[Text.UTF8Encoding]::new($false).GetBytes(($record|ConvertTo-Json -Compress));$temp=Join-Path $dir ('revision-tmp-'+[guid]::NewGuid().ToString('N'))
  $file=[IO.File]::Open($temp,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None);try{$file.Write($bytes,0,$bytes.Length);$file.Flush($true)}finally{$file.Dispose()}
  [IO.File]::Move($temp,(Join-Path $dir ('revision-{0:d10}-{1}.json' -f $number,$revision)))
  return @{status='saved';revision=$revision}
 } finally {$lock.Dispose()}
}
