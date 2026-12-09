. (Join-Path $PSScriptRoot 'organic-storefront-candidate.ps1')
function New-OrganicStorefrontCandidate {
 param([string]$ProductsRoot,[object]$Payload)
 $config=Get-OrganicStorefrontConfig $ProductsRoot
 if($config.status -ne 'present' -or -not $config.config.revision){throw 'Salve o domínio da vitrine antes de preparar a página.'}
 $preview=New-OrganicStorefrontPreview $ProductsRoot $Payload
 if($preview.status -ne 'created' -or $preview.version -cnotmatch '^[a-f0-9]{32}$'){throw 'Prévia indisponível.'}
 $latest=Get-OrganicLatestPreview $ProductsRoot
 if($latest.status -ne 'present' -or $latest.version -cne $preview.version -or $latest.domainRevision -cne $config.config.revision){throw 'A prévia ou o domínio mudou; prepare novamente.'}
 $htmlBytes=(Read-OrganicStorefrontPreview $ProductsRoot $preview.version 'index.html').bytes
 $html=[Text.UTF8Encoding]::new($false,$true).GetString($htmlBytes)
 $candidate=Convert-OrganicStorefrontPreviewToCandidate $html $preview.version ([string]$config.config.domain)
 $expected=@($latest.products|Where-Object {$_.imageId}|ForEach-Object {'image-'+$_.imageId+'.webp'}|Sort-Object -Unique)
 if(($expected -join '|') -cne (@($candidate.images|Sort-Object -Unique) -join '|')){throw 'As imagens da prévia estão inconsistentes.'}
 $root=Get-CanonicalExistingPath $ProductsRoot;$parent=Join-Path $root 'trafego-organico-vitrines';if(-not(Test-Path -LiteralPath $parent)){[IO.Directory]::CreateDirectory($parent)|Out-Null};$item=Get-Item -LiteralPath $parent -Force;if(-not $item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Pasta de vitrine insegura.'};$parent=Get-CanonicalExistingPath $parent;if(-not(Test-PathWithinDirectory -Path $parent -Directory $root)){throw 'Pasta fora da raiz.'}
 $version=[guid]::NewGuid().ToString('N');$stage=Join-Path $parent ('stage-'+$version);[IO.Directory]::CreateDirectory($stage)|Out-Null;$out=@()
 foreach($name in @($candidate.images)+@('index.html')){
  if($name -ceq 'index.html'){$bytes=[Text.UTF8Encoding]::new($false).GetBytes($candidate.html)}else{$bytes=(Read-OrganicStorefrontPreview $ProductsRoot $preview.version $name).bytes;$sha=[Security.Cryptography.SHA256]::Create();try{$hash=[BitConverter]::ToString($sha.ComputeHash($bytes)).Replace('-','').ToLowerInvariant()}finally{$sha.Dispose()};if($name -cne ('image-'+$hash+'.webp')){throw 'Imagem alterada.'}}
  [IO.File]::WriteAllBytes((Join-Path $stage $name),$bytes);$hash=[Security.Cryptography.SHA256]::Create();try{$digest=[BitConverter]::ToString($hash.ComputeHash($bytes)).Replace('-','').ToLowerInvariant()}finally{$hash.Dispose()};$out+=,@{name=$name;bytes=$bytes.LongLength;sha256=$digest}
 }
 $fresh=Get-OrganicLatestPreview $ProductsRoot;$again=Get-OrganicStorefrontConfig $ProductsRoot;if($fresh.version -cne $preview.version -or $again.status -ne 'present' -or $again.config.revision -cne $config.config.revision){throw 'Os dados mudaram durante a preparação.'}
 foreach($product in $latest.products){$draft=Get-OrganicDraft $ProductsRoot $product.id;$address=Get-OrganicAddress $ProductsRoot $product.id;if($draft.status -ne 'present' -or $draft.draft.revision -cne $product.revision -or $draft.draft.storefrontSelection -cne 'included' -or $address.status -ne 'present' -or $address.address.revision -cne $product.addressRevision){throw 'Um produto ou endereço mudou durante a preparação.'}}
 $identity=Get-OrganicStorefrontIdentity $ProductsRoot;$identityRevision=if($identity.status -eq 'present'){[string]$identity.identity.revision}elseif($identity.status -eq 'missing'){''}else{throw 'Identidade indisponível.'};if($identityRevision -cne $latest.identityRevision){throw 'A identidade da vitrine mudou durante a preparação.'}
 $manifest=@{schema=1;version=$version;previewVersion=$preview.version;domain=[string]$config.config.domain;account=[string]$config.config.account;domainRevision=[string]$config.config.revision;identityRevision=[string]$latest.identityRevision;createdAt=[DateTimeOffset]::UtcNow.ToString('o');products=$latest.products;files=$out}
 [IO.File]::WriteAllText((Join-Path $stage 'manifest.json'),($manifest|ConvertTo-Json -Depth 12 -Compress),[Text.UTF8Encoding]::new($false));[IO.Directory]::Move($stage,(Join-Path $parent ('version-'+$version)))
 return @{status='created';version=$version;count=$latest.products.Count;domain=$manifest.domain;message='Versão local preparada. Destinos e publicação ainda não foram verificados.'}
}
function Read-OrganicStorefrontCandidate {
 param([string]$ProductsRoot,[string]$Version,[string]$File)
 if($Version -cnotmatch '^[a-f0-9]{32}$' -or $File -cnotmatch '^(index\.html|image-[a-f0-9]{64}\.webp)$'){throw 'Arquivo inválido.'}
 $root=Get-CanonicalExistingPath $ProductsRoot;$parent=Join-Path $root 'trafego-organico-vitrines';$p=Get-Item -LiteralPath $parent -Force;if(!$p.PSIsContainer -or ($p.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Pasta insegura.'};$parent=Get-CanonicalExistingPath $parent;if(-not(Test-PathWithinDirectory $parent $root)){throw 'Pasta inválida.'}
 $dir=Join-Path $parent ('version-'+$Version);$entry=Get-Item -LiteralPath $dir -Force;if(!$entry.PSIsContainer -or ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Versão insegura.'};$dir=Get-CanonicalExistingPath $dir;if(-not(Test-PathWithinDirectory $dir $parent)){throw 'Versão inválida.'}
 $manifestPath=Join-Path $dir 'manifest.json';$item=Get-Item -LiteralPath $manifestPath -Force;if($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $item.Length -gt 1000000){throw 'Manifesto inválido.'};$manifest=[IO.File]::ReadAllText($manifestPath,[Text.Encoding]::UTF8)|ConvertFrom-Json
 if($manifest.schema -ne 1 -or $manifest.version -cne $Version){throw 'Manifesto inconsistente.'};$rows=@($manifest.files|Where-Object {$_.name -ceq $File});if($rows.Count -ne 1 -or $rows[0].sha256 -cnotmatch '^[a-f0-9]{64}$'){throw 'Arquivo não registrado.'}
 $target=Join-Path $dir $File;$fileItem=Get-Item -LiteralPath $target -Force;if($fileItem.PSIsContainer -or ($fileItem.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $fileItem.Length -gt 2000000 -or $fileItem.Length -ne [long]$rows[0].bytes){throw 'Arquivo inconsistente.'}
 $bytes=[IO.File]::ReadAllBytes($target);$sha=[Security.Cryptography.SHA256]::Create();try{$digest=[BitConverter]::ToString($sha.ComputeHash($bytes)).Replace('-','').ToLowerInvariant()}finally{$sha.Dispose()};if($digest -cne $rows[0].sha256){throw 'Arquivo alterado.'}
 return @{bytes=$bytes;type=if($File -ceq 'index.html'){'text/html; charset=utf-8'}else{'image/webp'}}
}

function Get-OrganicLatestStorefrontCandidate {
 param([string]$ProductsRoot)
 $root=Get-CanonicalExistingPath $ProductsRoot;$parent=Join-Path $root 'trafego-organico-vitrines';if(-not(Test-Path -LiteralPath $parent)){return @{status='missing'}}
 $item=Get-Item -LiteralPath $parent -Force;if(-not $item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Pasta insegura.'};$parent=Get-CanonicalExistingPath $parent;if(-not(Test-PathWithinDirectory $parent $root)){throw 'Pasta inválida.'}
 $versions=@(Get-ChildItem -LiteralPath $parent -Force | Where-Object {$_.Name -cmatch '^version-[a-f0-9]{32}$'} | Sort-Object CreationTimeUtc -Descending);if(!$versions.Count){return @{status='missing'}};if($versions.Count -gt 1 -and $versions[0].CreationTimeUtc -eq $versions[1].CreationTimeUtc){throw 'Versão mais recente ambígua.'}
 $version=$versions[0].Name.Substring(8);$null=Read-OrganicStorefrontCandidate $ProductsRoot $version 'index.html';$path=Join-Path $versions[0].FullName 'manifest.json';$manifest=[IO.File]::ReadAllText($path,[Text.Encoding]::UTF8)|ConvertFrom-Json
 if($manifest.schema -ne 1 -or $manifest.version -cne $version -or @($manifest.products).Count -lt 1 -or @($manifest.products).Count -gt 1000){throw 'Manifesto inválido.'}
 foreach($file in @($manifest.files)){if([string]$file.name -cnotmatch '^(index\.html|image-[a-f0-9]{64}\.webp)$'){throw 'Arquivo inválido.'};$null=Read-OrganicStorefrontCandidate $ProductsRoot $version ([string]$file.name)}
 return @{status='present';schema=2;version=$version;createdAt=[string]$manifest.createdAt;products=@($manifest.products);domainRevision=[string]$manifest.domainRevision;identityRevision=if($null -ne $manifest.PSObject.Properties['identityRevision']){[string]$manifest.identityRevision}else{$null}}
}