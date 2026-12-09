function Write-OrganicUploadEvent {
 param([string]$Directory,[string]$OperationId,[string]$Name,[string]$State)
 if($OperationId -cnotmatch '^[a-f0-9]{32}$' -or -not $Name -or $Name.Length -gt 200 -or $Name -in @('.','..') -or $Name -match '[/\\\x00-\x1f]' -or $State -notin @('intent','confirmed','unknown')){throw 'Evento inválido.'}
 $dir=Get-Item -LiteralPath $Directory -Force -ErrorAction Stop;if(-not $dir.PSIsContainer -or ($dir.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Pasta insegura.'}
 $event=@{schema=1;operationId=$OperationId;name=$Name;state=$State;timestamp=[DateTimeOffset]::UtcNow.ToString('o')};$bytes=[Text.UTF8Encoding]::new($false).GetBytes(($event|ConvertTo-Json -Compress));$filename='event-'+$OperationId+'-'+[guid]::NewGuid().ToString('N')+'.json';$stream=[IO.File]::Open((Join-Path $dir.FullName $filename),[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
 try{$stream.Write($bytes,0,$bytes.Length);$stream.Flush($true)}finally{$stream.Dispose()}
}
function Invoke-OrganicJournaledFileSimulation {
 param([string]$Directory,[string]$OperationId,[object]$File,[scriptblock]$SendFile)
 $name=[string]$File.name
 Write-OrganicUploadEvent $Directory $OperationId $name 'intent'
 try {$outcome=& $SendFile $File;if($outcome -ne 'confirmed'){throw 'Resultado não confirmado.'}}
 catch {try{Write-OrganicUploadEvent $Directory $OperationId $name 'unknown'}catch{};return 'unknown'}
 try{Write-OrganicUploadEvent $Directory $OperationId $name 'confirmed'}catch{return 'unknown'}
 return 'confirmed'
}
function Get-OrganicUploadUncertainEvents {
 param([string]$Directory,[string]$OperationId)
 if($OperationId -cnotmatch '^[a-f0-9]{32}$'){throw 'Operação inválida.'}
 $dir=Get-Item -LiteralPath $Directory -Force -ErrorAction Stop;if(-not $dir.PSIsContainer -or ($dir.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Pasta insegura.'}
 $groups=@{}
 foreach($f in @(Get-ChildItem -LiteralPath $dir.FullName -File -Force | Where-Object {$_.Name -cmatch ('^event-'+$OperationId+'-[a-f0-9]{32}\.json$')})){
  if(($f.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $f.Length -gt 4096){throw 'Evento inseguro.'}
  try{$e=[IO.File]::ReadAllText($f.FullName,[Text.Encoding]::UTF8)|ConvertFrom-Json}catch{throw 'Evento ilegível.'}
  $name=[string]$e.name;$state=[string]$e.state
  if($e.schema -ne 1 -or [string]$e.operationId -cne $OperationId -or -not $name -or $name.Length -gt 200 -or $name -match '[/\\\x00-\x1f]' -or $name -in @('.','..') -or $state -notin @('intent','confirmed','unknown')){throw 'Evento inválido.'}
  if(-not $groups.ContainsKey($name)){$groups[$name]=@{intent=0;confirmed=0;unknown=0}};$groups[$name][$state]++
 }
 $uncertain=@();foreach($name in $groups.Keys){$g=$groups[$name];if($g.intent -ne 1 -or $g.confirmed -ne 1 -or $g.unknown -ne 0){$uncertain+=,$name}}
 return $uncertain
}
