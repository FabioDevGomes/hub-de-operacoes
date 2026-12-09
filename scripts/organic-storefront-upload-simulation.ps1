function Invoke-OrganicStorefrontUploadSimulation {
 param([object]$Plan,[scriptblock]$RecheckPlan,[scriptblock]$CheckCurrent,[scriptblock]$ReadFile,[scriptblock]$IsTargetFree,[scriptblock]$Journal,[scriptblock]$SendFile)
 if($Plan.status -ne 'prepared' -or $Plan.version -cnotmatch '^[a-f0-9]{32}$'){return @{status='blocked';message='Plano indisponível.';results=@()}}
 $files=@($Plan.files);$names=[Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
 foreach($file in $files){if([string]$file.name -cnotmatch '^(index\.html|image-[a-f0-9]{64}\.webp)$' -or -not $names.Add([string]$file.name)){return @{status='blocked';message='Manifesto inválido.';results=@()}}}
 if(!$files.Count -or $files[-1].name -cne 'index.html'){return @{status='blocked';message='Homepage deve ser enviada por último.';results=@()}}
 $fresh=& $RecheckPlan
 if($fresh.status -ne 'prepared' -or $fresh.version -cne $Plan.version -or $fresh.domain -cne $Plan.domain -or $fresh.account -cne $Plan.account -or $fresh.rootDirectory -cne $Plan.rootDirectory -or (($fresh.files|ConvertTo-Json -Compress) -cne ($files|ConvertTo-Json -Compress))){return @{status='blocked';message='Plano ou destino mudou.';results=@()}}
 $results=[Collections.Generic.List[object]]::new()
 foreach($file in $files){
  try{if(-not (& $CheckCurrent $Plan.version)){return @{status='partial';message='A homepage mudou durante o envio.';results=@($results.ToArray())}}}catch{return @{status='partial';message='Não foi possível confirmar a homepage.';results=@($results.ToArray())}}
  try{$content=& $ReadFile ([string]$file.name);if($content -isnot [byte[]] -or $content.LongLength -ne [long]$file.sizeBytes){throw 'Arquivo inconsistente.'};if(-not (& $IsTargetFree ([string]$file.name))){return @{status='partial';message='Destino ocupado; envio interrompido.';results=@($results.ToArray())}}}catch{return @{status='partial';message='Não foi possível reconferir arquivo ou destino.';results=@($results.ToArray())}}
  try{& $Journal ([string]$file.name) 'intent';$answer=& $SendFile ([string]$file.name) $content;if($answer -ne 'confirmed'){throw 'Envio não confirmado.'};& $Journal ([string]$file.name) 'confirmed';$results.Add(@{name=[string]$file.name;status='confirmed'})}
  catch{try{& $Journal ([string]$file.name) 'unknown'}catch{};$results.Add(@{name=[string]$file.name;status='unknown'});return @{status='partial';message='Resultado não confirmado; confira o histórico antes de repetir.';results=@($results.ToArray())}}
 }
 return @{status='complete';message='Envio confirmado; confira o endereço público.';results=@($results.ToArray())}
}
