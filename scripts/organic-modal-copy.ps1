function New-OrganicModalCopy {
 param([string]$ProductsRoot,[object]$Payload)
 $id=[string]$Payload.deliveryId;$addressRevision=[string]$Payload.addressRevision;$domainRevision=[string]$Payload.domainRevision;$source=[string]$Payload.sourceDirectory
 if($id -cnotmatch '^delivery-[A-Za-z0-9-]{1,100}$' -or $addressRevision -cnotmatch '^[a-f0-9]{32}$' -or $domainRevision -cnotmatch '^[a-f0-9]{32}$'){throw 'Referência da entrega inválida.'}
 $checkAddress={ $a=Get-OrganicAddress $ProductsRoot $id;$c=Get-OrganicStorefrontConfig $ProductsRoot;if($a.status -ne 'present' -or $a.address.revision -cne $addressRevision -or $a.address.type -cne 'popup' -or $c.status -ne 'present' -or $c.config.revision -cne $domainRevision -or $a.address.domain -cne $c.config.domain -or $a.address.account -cne $c.config.account){throw 'Endereço planejado ausente ou desatualizado.'} }
 & $checkAddress
 $inventory=Get-OrganicModalSourceInventory $ProductsRoot $source
 $root=Get-CanonicalExistingPath $ProductsRoot;$parent=Join-Path $root 'trafego-organico-bases';if(-not(Test-Path -LiteralPath $parent)){[IO.Directory]::CreateDirectory($parent)|Out-Null};$item=Get-Item -LiteralPath $parent -Force;if(-not $item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Pasta orgânica insegura.'};$parent=Get-CanonicalExistingPath $parent;if(-not(Test-PathWithinDirectory -Path $parent -Directory $root)){throw 'Pasta orgânica fora da raiz.'}
 if((Test-PathWithinDirectory -Path $inventory.source -Directory $parent) -or $inventory.source -ieq $parent){throw 'A origem não pode estar na pasta de cópias orgânicas.'}
 $version=[guid]::NewGuid().ToString('N');$stage=Join-Path $parent ('stage-'+$version);[IO.Directory]::CreateDirectory($stage)|Out-Null;$target=Join-Path $stage 'arquivos';[IO.Directory]::CreateDirectory($target)|Out-Null
 foreach($row in $inventory.files){
  $relative=[string]$row.name;$src=Join-Path $inventory.source ($relative.Replace('/','\'));$dest=Join-Path $target ($relative.Replace('/','\'))
  $sourceItem=Get-Item -LiteralPath $src -Force;if($sourceItem.PSIsContainer -or ($sourceItem.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Arquivo de origem alterado ou inseguro.'}
  $dir=[IO.Path]::GetDirectoryName($dest);[IO.Directory]::CreateDirectory($dir)|Out-Null
  if((Get-FileHash -LiteralPath $src -Algorithm SHA256).Hash -ine $row.sha256){throw 'A origem mudou durante a cópia.'}
  [IO.File]::Copy($src,$dest,$false)
  if((Get-FileHash -LiteralPath $dest -Algorithm SHA256).Hash -ine $row.sha256 -or (Get-FileHash -LiteralPath $src -Algorithm SHA256).Hash -ine $row.sha256){throw 'Não foi possível confirmar a integridade da cópia.'}
 }
 $again=Get-OrganicModalSourceInventory $ProductsRoot $source
 $before=($inventory.files|ConvertTo-Json -Depth 8 -Compress);$after=($again.files|ConvertTo-Json -Depth 8 -Compress)
 if($before -cne $after){throw 'A origem mudou durante a cópia.'}; & $checkAddress
 $created=[DateTimeOffset]::UtcNow.ToString('o');$manifest=@{schema=2;type='popup';version=$version;deliveryId=$id;addressRevision=$addressRevision;domainRevision=$domainRevision;createdAt=$created;files=@($inventory.files)}
 [IO.File]::WriteAllText((Join-Path $stage 'manifest.json'),($manifest|ConvertTo-Json -Depth 8 -Compress),[Text.UTF8Encoding]::new($false));[IO.Directory]::Move($stage,(Join-Path $parent ('version-'+$version)))
 return @{status='created';version=$version;createdAt=$created;fileCount=$inventory.files.Count}
}
