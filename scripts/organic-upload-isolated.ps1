# Motor de ensaio. Não contém credenciais, acesso à rede ou rota de publicação.
function Invoke-OrganicUploadSimulation {
 param([object]$Version,[object]$Destination,[scriptblock]$CheckCurrent,[scriptblock]$RecheckDestination,[scriptblock]$SendFile)
 if(-not $Version -or $Version.status -ne 'present' -or $Version.state -ne 'current' -or -not $Destination -or $Destination.status -ne 'clear'){return @{status='blocked';reason='Versão ou destino não confirmado.';results=@()}}
 $files=@($Version.manifest.files);if(!$files.Count -or @($files|Where-Object {$_.name -ceq 'index.html'}).Count -ne 1){return @{status='blocked';reason='Manifesto inválido.';results=@()}}
 $names=[Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase);foreach($file in $files){$name=[string]$file.name;if(!$name -or $name -in @('.','..') -or $name -match '[/\\\x00-\x1f]' -or -not $names.Add($name)){return @{status='blocked';reason='Nome de arquivo inválido.';results=@()}}}
 $current=& $CheckCurrent;if(-not $current -or $current.status -ne 'present' -or $current.state -ne 'current' -or $current.version -cne $Version.version -or $current.raw -cne $Version.raw){return @{status='blocked';reason='Versão alterada.';results=@()}}
 $remote=& $RecheckDestination;if(-not $remote -or $remote.status -ne 'clear' -or $remote.version -cne $Version.version -or $remote.domain -cne $Destination.domain -or $remote.account -cne $Destination.account -or $remote.directory -cne $Destination.directory -or $remote.rootDirectory -cne $Destination.rootDirectory){return @{status='blocked';reason='Destino alterado ou conflito.';results=@()}}
 $ordered=@($files|Where-Object {$_.name -cne 'index.html'})+@($files|Where-Object {$_.name -ceq 'index.html'});$results=[Collections.Generic.List[object]]::new()
 foreach($file in $ordered){
  $current=& $CheckCurrent;if(-not $current -or $current.status -ne 'present' -or $current.state -ne 'current' -or $current.version -cne $Version.version -or $current.raw -cne $Version.raw){return @{status='partial';reason='Versão alterada durante envio.';results=@($results.ToArray())}}
  try {$outcome=& $SendFile $file;if($outcome -ne 'confirmed'){throw 'Resultado não confirmado.'};$results.Add(@{name=[string]$file.name;status='confirmed'})}catch{$results.Add(@{name=[string]$file.name;status='unknown'});return @{status='partial';reason='Resultado do arquivo não confirmado; não repetir automaticamente.';results=@($results.ToArray())}}
 }
 return @{status='complete';results=@($results.ToArray())}
}

# O arquivo de bloqueio é mantido; a exclusão não é necessária para liberar o lock.
function Invoke-OrganicUploadWithLock {
 param([string]$LockPath,[object]$Version,[object]$Destination,[scriptblock]$CheckCurrent,[scriptblock]$RecheckDestination,[scriptblock]$SendFile)
 if(-not $LockPath -or -not [IO.Path]::IsPathRooted($LockPath)){throw 'Bloqueio indisponível.'}
 if((Test-Path -LiteralPath $LockPath) -and ((Get-Item -LiteralPath $LockPath -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Bloqueio inseguro.'}
 $lock=$null
 try {
  try {$lock=[IO.File]::Open($LockPath,[IO.FileMode]::OpenOrCreate,[IO.FileAccess]::ReadWrite,[IO.FileShare]::None)} catch [IO.IOException] {return @{status='blocked';reason='Outra operação está em andamento.';results=@()}}
  return Invoke-OrganicUploadSimulation $Version $Destination $CheckCurrent $RecheckDestination $SendFile
 } finally {if($lock){$lock.Dispose()}}
}
