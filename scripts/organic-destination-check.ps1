function Get-OrganicRemoteDirectory {
 param([string]$Token,[string]$Account,[string]$Domain,[string]$Directory)
 $base='https://developers.hostinger.com/api/hosting/v1/accounts/{0}/domains/{1}/files' -f [uri]::EscapeDataString($Account),[uri]::EscapeDataString($Domain)
 $items=[Collections.Generic.List[object]]::new();$seen=[Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal);$offset=0;$total=$null
 do {
  $query='max_depth=1&max_items=1000&offset='+$offset;if($Directory){$query+='&directory='+[uri]::EscapeDataString($Directory)}
  Wait-HostingerRequestSlot
  $r=Invoke-RestMethod -Method Get -Uri ($base+'?'+$query) -Headers @{Authorization="Bearer $Token";Accept='application/json'} -TimeoutSec 30
  $n=0;$o=0;if($null -eq $r -or $null -eq $r.PSObject.Properties['items'] -or -not [int]::TryParse([string]$r.total_items,[ref]$n) -or $n -lt 0 -or $n -gt 10000 -or -not [int]::TryParse([string]$r.offset,[ref]$o) -or $o -ne $offset){throw 'Listagem remota incompleta.'}
  if($null -ne $total -and $total -ne $n){throw 'Listagem mudou durante a consulta.'};$total=$n
  $page=@($r.items);if(($page.Count -eq 0 -and $offset -lt $total) -or $offset+$page.Count -gt $total){throw 'Listagem remota incompleta.'}
  foreach($item in $page){$path=[string]$item.path;$type=([string]$item.type).ToLowerInvariant();$prefix=if($Directory){$Directory+'/'}else{''};if($Directory -and $path -and -not $path.Contains('/')){$path=$prefix+$path};if(-not $path.StartsWith($prefix,[StringComparison]::Ordinal) -or -not $path.Substring($prefix.Length) -or $path.Substring($prefix.Length).Contains('/') -or $path -match '[\\\x00-\x1f]' -or $path.Substring($prefix.Length) -in @('.','..') -or $type -notin @('file','directory','dir','symlink','link') -or -not $seen.Add($path)){throw 'Listagem remota ambígua.'};$items.Add(@{path=$path;type=$type})}
  $offset+=$page.Count
 } while($offset -lt $total)
 return @($items.ToArray())
}
function Test-OrganicDestination {
 param([string]$ProductsRoot,[object]$Payload)
 $id=[string]$Payload.deliveryId;$version=Get-OrganicReviewVersion $ProductsRoot $id
 if($version.status -ne 'present' -or $version.state -ne 'current'){return @{status='unconfirmed';message='A versão orgânica está ausente, desatualizada ou não pôde ser confirmada.'}}
 if($version.manifest.schema -eq 2){return @{status='unconfirmed';message='A publicação da página modal com subpastas ainda não está disponível.'}}
 $address=Get-OrganicAddress $ProductsRoot $id;if($address.status -ne 'present'){return @{status='unconfirmed';message='Endereço planejado indisponível.'}}
 $a=$address.address;$slug=[string]$a.slug;if($slug -cnotmatch '^[a-z0-9]+(?:-[a-z0-9]+)*$'){throw 'Endereço inválido.'}
 $site=Confirm-OrganicHostingerSite $ProductsRoot;if($site.status -ne 'confirmed' -or $site.domain -cne [string]$a.domain -or $site.account -cne [string]$a.account){return @{status='unconfirmed';message='Não foi possível confirmar o site e a conta do endereço.'}}
 $token=Get-HostingerToken;$dir='';$parts=@('produtos',$slug);$conflicts=[Collections.Generic.List[string]]::new();$missing=$false
 foreach($part in $parts){$entries=@(Get-OrganicRemoteDirectory $token $site.account $site.domain $dir);$path=if($dir){$dir+'/'+$part}else{$part};$found=@($entries|Where-Object {$_.path -ieq $path});if(!$found.Count){$missing=$true;break};if($found.Count -ne 1){throw 'Caminho ambíguo.'};if($found[0].path -cne $path -or $found[0].type -notin @('directory','dir')){$conflicts.Add([string]$found[0].path);break};$dir=$path}
 if(-not $missing -and $conflicts.Count -eq 0){$entries=@(Get-OrganicRemoteDirectory $token $site.account $site.domain $dir);foreach($entry in @($version.manifest.files)){$target=$dir+'/'+[string]$entry.name;foreach($existing in @($entries|Where-Object {$_.path -ieq $target})){$conflicts.Add([string]$existing.path)}}}
 $again=Get-OrganicReviewVersion $ProductsRoot $id;if($again.status -ne 'present' -or $again.state -ne 'current' -or $again.version -cne $version.version -or $again.raw -cne $version.raw){return @{status='unconfirmed';message='A versão ou o endereço mudou durante a conferência.'}}
 $state=if($conflicts.Count){'conflict'}else{'clear'}
 return @{status=$state;version=$version.version;domain=$site.domain;account=$site.account;rootDirectory=$site.rootDirectory;directory=('produtos/'+$slug);canonical=$version.canonical;checkedAtUtc=[DateTimeOffset]::UtcNow.ToString('o');fileCount=@($version.manifest.files).Count;conflicts=@($conflicts.ToArray())}
}
