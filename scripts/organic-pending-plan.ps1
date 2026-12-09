function Get-OrganicPendingUploadSelection {
 param([object]$Version,[object]$Reconciliation)
 if($Version.status -ne 'present' -or $Version.state -ne 'current' -or $Reconciliation.status -ne 'review_required' -or [string]$Version.version -cne [string]$Reconciliation.version){return @{status='blocked';message='Versão ou tentativa não confirmada.'}}
 $manifest=@($Version.manifest.files);$inventory=@($Reconciliation.files)
 if(!$manifest.Count -or $manifest.Count -ne $inventory.Count){return @{status='blocked';message='Inventário incompleto.'}}
 $names=[Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase);$pending=[Collections.Generic.List[object]]::new();$preserved=0
 foreach($file in $manifest){
  $name=[string]$file.name
  if(!$name -or $name -in @('.','..') -or $name -match '[/\\\x00-\x1f]' -or -not $names.Add($name)){return @{status='blocked';message='Manifesto inválido.'}}
  $matches=@($inventory|Where-Object {$_.name -ceq $name});if($matches.Count -ne 1){return @{status='blocked';message='Inventário ambíguo.'}}
  $item=$matches[0];if($item.local -eq 'unknown' -or $item.remote -eq 'occupied'){return @{status='blocked';message='Há resultado incerto ou caminho ocupado; confira antes de continuar.'}}
  if($item.remote -eq 'file'){$preserved++;continue}
  if($item.remote -ne 'not_found' -or $item.local -ne 'no_result'){return @{status='blocked';message='O estado do arquivo não permite reenvio seguro.'}}
  $pending.Add($file)
 }
 $ordered=@($pending.ToArray()|Where-Object {$_.name -cne 'index.html'})+@($pending.ToArray()|Where-Object {$_.name -ceq 'index.html'})
 return @{status='prepared';files=$ordered;preservedCount=$preserved;message='Arquivos existentes serão preservados; a listagem não compara conteúdo.'}
}
function Get-OrganicPendingUploadPreview {
 param([string]$ProductsRoot,[object]$Payload)
 $id=[string]$Payload.deliveryId
 if($id -cnotmatch '^delivery-[A-Za-z0-9-]{1,100}$'){throw 'Entrega inválida.'}
 $version=Get-OrganicReviewVersion $ProductsRoot $id
 $reconciliation=Get-OrganicUploadReconciliation $ProductsRoot $Payload
 $selection=Get-OrganicPendingUploadSelection $version $reconciliation
 if($selection.status -ne 'prepared'){return $selection}
 return @{status='prepared';version=$version.version;domain=$reconciliation.domain;directory=$reconciliation.directory;files=@($selection.files|ForEach-Object {@{name=[string]$_.name;sizeBytes=[long]$_.bytes}});preservedCount=$selection.preservedCount;message=$selection.message}
}
