function New-OrganicPendingAttempt {
 param([string]$Directory,[string]$TargetKey,[object]$Parent,[string]$OperationId)
 if($TargetKey -cnotmatch '^[a-f0-9]{64}$' -or $OperationId -cnotmatch '^[a-f0-9]{32}$' -or [string]$Parent.operationId -cnotmatch '^[a-f0-9]{32}$' -or $OperationId -ceq [string]$Parent.operationId){throw 'Identidade de tentativa inválida.'}
 $dir=Get-Item -LiteralPath $Directory -Force -ErrorAction Stop
 if(-not $dir.PSIsContainer -or ($dir.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Pasta insegura.'}
 $claim=Join-Path $dir.FullName ('operation-'+$OperationId+'.claim')
 try{$stream=[IO.File]::Open($claim,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)}catch [IO.IOException]{throw 'Identificador de operação já utilizado.'}
 try{$stream.Flush($true)}finally{$stream.Dispose()}
 $attempt=@{schema=1;targetKey=$TargetKey;operationId=$OperationId;parentOperationId=[string]$Parent.operationId;deliveryId=[string]$Parent.deliveryId;version=[string]$Parent.version;domain=[string]$Parent.domain;account=[string]$Parent.account;directory=[string]$Parent.directory;startedAt=[DateTimeOffset]::UtcNow.ToString('o')}
 $bytes=[Text.UTF8Encoding]::new($false).GetBytes(($attempt|ConvertTo-Json -Compress));$path=Join-Path $dir.FullName ('attempt-'+$TargetKey+'-'+$OperationId+'.json')
 $stream=[IO.File]::Open($path,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
 try{$stream.Write($bytes,0,$bytes.Length);$stream.Flush($true)}finally{$stream.Dispose()}
 return $attempt
}
