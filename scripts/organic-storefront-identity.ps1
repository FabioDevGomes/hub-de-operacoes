function Get-OrganicStorefrontIdentity {
 param([string]$ProductsRoot)
 $dir=Get-OrganicStorefrontDirectory $ProductsRoot $false
 if(-not $dir){return @{status='missing'}}
 $rows=@(Get-ChildItem -LiteralPath $dir -File | Where-Object {$_.Name -cmatch '^identity-[0-9]{10}-[a-f0-9]{32}\.json$'} | Sort-Object Name)
 if(!$rows.Count){return @{status='missing'}}
 $f=$rows[-1];if(($f.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $f.Length -gt 16384){throw 'Configuração inválida.'}
 $value=[IO.File]::ReadAllText($f.FullName,[Text.Encoding]::UTF8)|ConvertFrom-Json
 if($value.schema -ne 1 -or [string]$value.revision -cnotmatch '^[a-f0-9]{32}$' -or $f.Name -cnotmatch ('^identity-[0-9]{10}-'+$value.revision+'\.json$')){throw 'Configuração inválida.'}
 return @{status='present';identity=$value}
}
function Save-OrganicStorefrontIdentity {
 param([string]$ProductsRoot,[object]$Payload)
 $name=([string]$Payload.name).Trim();$intro=([string]$Payload.intro).Trim();$disclosure=([string]$Payload.disclosure).Trim();$expected=[string]$Payload.expectedRevision
 if(!$name -or $name.Length -gt 120 -or $intro.Length -gt 1000 -or $disclosure.Length -gt 500 -or ($expected -and $expected -cnotmatch '^[a-f0-9]{32}$')){throw 'Confira os dados da vitrine.'}
 $dir=Get-OrganicStorefrontDirectory $ProductsRoot $true;$lockPath=Join-Path $dir 'identity.lock'
 if((Test-Path -LiteralPath $lockPath) -and ((Get-Item -LiteralPath $lockPath -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Bloqueio inseguro.'}
 $lock=[IO.File]::Open($lockPath,[IO.FileMode]::OpenOrCreate,[IO.FileAccess]::ReadWrite,[IO.FileShare]::None)
 try{
  $current=Get-OrganicStorefrontIdentity $ProductsRoot
  if(($current.status -eq 'present' -and $current.identity.revision -cne $expected) -or ($current.status -eq 'missing' -and $expected)){return @{status='conflict'}}
  $rows=@(Get-ChildItem -LiteralPath $dir -File | Where-Object {$_.Name -cmatch '^identity-[0-9]{10}-[a-f0-9]{32}\.json$'})
  $revision=[guid]::NewGuid().ToString('N');$data=@{schema=1;revision=$revision;name=$name;intro=$intro;disclosure=$disclosure;savedAt=[DateTime]::UtcNow.ToString('o')}
  $temp=Join-Path $dir ('identity-tmp-'+[guid]::NewGuid().ToString('N'));$bytes=[Text.UTF8Encoding]::new($false).GetBytes(($data|ConvertTo-Json -Compress));$f=[IO.File]::Open($temp,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None);try{$f.Write($bytes,0,$bytes.Length);$f.Flush($true)}finally{$f.Dispose()};[IO.File]::Move($temp,(Join-Path $dir ('identity-{0:d10}-{1}.json' -f ($rows.Count+1),$revision)))
  return @{status='saved';revision=$revision}
 }finally{$lock.Dispose()}
}
