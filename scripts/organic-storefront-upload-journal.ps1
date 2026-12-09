function Get-OrganicStorefrontJournalRoot {
 param([string]$ProductsRoot,[bool]$Create)
 $root=Get-CanonicalExistingPath $ProductsRoot;$dir=Join-Path $root 'trafego-organico-vitrine-envios'
 if(-not(Test-Path -LiteralPath $dir)){if(-not $Create){return $null};[IO.Directory]::CreateDirectory($dir)|Out-Null}
 $item=Get-Item -LiteralPath $dir -Force
 if(-not $item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Histórico inseguro.'}
 $dir=Get-CanonicalExistingPath $dir;if(-not(Test-PathWithinDirectory -Path $dir -Directory $root)){throw 'Histórico fora da raiz.'};return $dir
}
function Get-OrganicStorefrontTargetKey {
 param([string]$Account,[string]$Domain)
 if($Account -cnotmatch '^[A-Za-z0-9_-]{1,100}$' -or $Domain -cnotmatch '^[a-z0-9.-]{1,253}$'){throw 'Destino inválido.'}
 $sha=[Security.Cryptography.SHA256]::Create();try{return [BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($Account+'|'+$Domain+'|'))).Replace('-','').ToLowerInvariant()}finally{$sha.Dispose()}
}
function Invoke-OrganicStorefrontWithJournal {
 param([string]$ProductsRoot,[object]$Plan,[string]$OperationId,[scriptblock]$Execute,[scriptblock]$Validate)
 if($Plan.status -ne 'prepared' -or $Plan.version -cnotmatch '^[a-f0-9]{32}$' -or $OperationId -cnotmatch '^[a-f0-9]{32}$'){throw 'Operação inválida.'}
 $dir=Get-OrganicStorefrontJournalRoot $ProductsRoot $true;$key=Get-OrganicStorefrontTargetKey $Plan.account $Plan.domain
 $lockPath=Join-Path $dir ('target-'+$key+'.lock');if((Test-Path -LiteralPath $lockPath) -and ((Get-Item -LiteralPath $lockPath -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Bloqueio inseguro.'}
 try{$lock=[IO.File]::Open($lockPath,[IO.FileMode]::OpenOrCreate,[IO.FileAccess]::ReadWrite,[IO.FileShare]::None)}catch [IO.IOException]{return @{status='blocked';message='Outra publicação está em andamento.'}}
 try{
  $marker=Join-Path $dir ('target-'+$key+'.json');if(Test-Path -LiteralPath $marker){return @{status='blocked';message='Há tentativa anterior; confira o histórico antes de repetir.'}}
  if($Validate -and -not (& $Validate)){return @{status='blocked';message='A versão ou o destino mudou; confira novamente.'}}
  $claim=Join-Path $dir ('operation-'+$OperationId+'.claim');try{$stream=[IO.File]::Open($claim,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)}catch [IO.IOException]{return @{status='blocked';message='Operação já registrada.'}};try{$stream.Flush($true)}finally{$stream.Dispose()}
  $meta=@{schema=1;operationId=$OperationId;version=[string]$Plan.version;domain=[string]$Plan.domain;account=[string]$Plan.account;files=@($Plan.files|ForEach-Object {[string]$_.name});startedAt=[DateTimeOffset]::UtcNow.ToString('o')};$bytes=[Text.UTF8Encoding]::new($false).GetBytes(($meta|ConvertTo-Json -Compress));$stream=[IO.File]::Open($marker,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None);try{$stream.Write($bytes,0,$bytes.Length);$stream.Flush($true)}finally{$stream.Dispose()}
  return & $Execute $dir $OperationId
 }finally{$lock.Dispose()}
}
function Get-OrganicStorefrontUploadHistory {
 param([string]$ProductsRoot,[string]$Account,[string]$Domain)
 $dir=Get-OrganicStorefrontJournalRoot $ProductsRoot $false;if(-not $dir){return @{status='empty'}}
 $key=Get-OrganicStorefrontTargetKey $Account $Domain;$path=Join-Path $dir ('target-'+$key+'.json');if(-not(Test-Path -LiteralPath $path)){return @{status='empty'}}
 $item=Get-Item -LiteralPath $path -Force;if($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $item.Length -gt 8192){throw 'Histórico inválido.'}
 $m=[IO.File]::ReadAllText($path,[Text.Encoding]::UTF8)|ConvertFrom-Json
 if($m.schema -ne 1 -or [string]$m.operationId -cnotmatch '^[a-f0-9]{32}$' -or [string]$m.version -cnotmatch '^[a-f0-9]{32}$' -or [string]$m.account -cne $Account -or [string]$m.domain -cne $Domain){throw 'Registro inconsistente.'}
 $expected=@($m.files);$set=[Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase);if(!$expected.Count -or $expected.Count -gt 1000){throw 'Arquivos do registro inválidos.'};foreach($name in $expected){if([string]$name -cnotmatch '^(index\.html|image-[a-f0-9]{64}\.webp)$' -or -not $set.Add([string]$name)){throw 'Arquivos do registro inválidos.'}};if(-not $set.Contains('index.html')){throw 'Homepage ausente.'}
 $uncertain=@(Get-OrganicUploadUncertainEvents $dir ([string]$m.operationId))
 $events=@(Get-ChildItem -LiteralPath $dir -File -Force | Where-Object {$_.Name -cmatch ('^event-'+[string]$m.operationId+'-[a-f0-9]{32}\.json$')});if($events.Count -gt 3000){throw 'Histórico excede limite.'}
 $groups=@{};foreach($event in $events){if(($event.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $event.Length -gt 4096){throw 'Evento inseguro.'};$e=[IO.File]::ReadAllText($event.FullName,[Text.Encoding]::UTF8)|ConvertFrom-Json;$name=[string]$e.name;$state=[string]$e.state;if($e.schema -ne 1 -or [string]$e.operationId -cne [string]$m.operationId -or $name -cnotmatch '^(index\.html|image-[a-f0-9]{64}\.webp)$' -or $state -notin @('intent','confirmed','unknown')){throw 'Evento inválido.'};if(-not $groups.ContainsKey($name)){$groups[$name]=@{intent=0;confirmed=0;unknown=0}};$groups[$name][$state]++}
 $files=@();foreach($name in @($groups.Keys|Sort-Object)){$g=$groups[$name];$state=if($g.intent -eq 1 -and $g.confirmed -eq 1 -and $g.unknown -eq 0){'confirmed'}else{'unknown'};$files+=,@{name=$name;status=$state}}
 $complete=$files.Count -eq $expected.Count -and @($files|Where-Object {$_.status -ne 'confirmed' -or -not $set.Contains([string]$_.name)}).Count -eq 0
 return @{status='present';operationId=[string]$m.operationId;version=[string]$m.version;domain=$Domain;startedAt=[string]$m.startedAt;uncertain=$uncertain;files=$files;expectedCount=$expected.Count;sendConfirmed=$complete;message='Confira os arquivos e o endereço público antes de repetir qualquer envio.'}
}
