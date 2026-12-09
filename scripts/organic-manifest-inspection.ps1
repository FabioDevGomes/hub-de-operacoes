function Test-OrganicManifestFiles {
 param([string]$ProductsRoot,[string]$VersionDirectory,[object]$Manifest)
 if([int]$Manifest.schema -notin @(1,2) -or [string]$Manifest.version -cnotmatch '^[a-f0-9]{32}$' -or [string]$Manifest.deliveryId -cnotmatch '^delivery-[A-Za-z0-9-]{1,100}$'){throw 'Manifesto orgânico inválido.'}
 if([int]$Manifest.schema -eq 2 -and [string]$Manifest.type -cne 'popup'){throw 'Tipo da versão inválido.'}
 $root=Get-CanonicalExistingPath $ProductsRoot;$dir=Get-CanonicalExistingPath $VersionDirectory
 if(-not(Test-PathWithinDirectory -Path $dir -Directory $root)){throw 'Versão fora da pasta de produtos.'}
 $folder=Join-Path $dir 'arquivos';$listing=Get-OrganicModalSourceInventory $ProductsRoot $folder
 $entries=@($Manifest.files);if(!$entries.Count -or $entries.Count -gt 500 -or $entries.Count -ne $listing.files.Count){throw 'Inventário não corresponde ao manifesto.'}
 $byName=@{};foreach($file in $listing.files){$byName[[string]$file.name]=$file}
 $seen=[Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
 foreach($entry in $entries){$name=[string]$entry.name;if(!$seen.Add($name) -or !$byName.ContainsKey($name) -or [string]$entry.sha256 -cnotmatch '^[a-fA-F0-9]{64}$'){throw 'Arquivo inválido no manifesto.'};$actual=$byName[$name];if([string]$actual.name -cne $name -or [long]$actual.bytes -ne [long]$entry.bytes -or [string]$actual.sha256 -ine [string]$entry.sha256){throw 'Integridade dos arquivos não confirmada.'}}
 return @{status='verified';base=$listing.source;files=$listing.files;type=if([int]$Manifest.schema -eq 2){'popup'}else{'robusta'}}
}
