function Get-OrganicStorefrontUploadPlan {
 param([string]$ProductsRoot,[object]$Payload)
 $expectedVersion=[string]$Payload.version
 if($expectedVersion -cnotmatch '^[a-f0-9]{32}$'){return @{status='blocked';message='Versão da homepage inválida.'}}
 $candidate=Get-OrganicLatestStorefrontCandidate $ProductsRoot
 if($candidate.status -ne 'present' -or $candidate.version -cne $expectedVersion){return @{status='blocked';message='A homepage mudou. Prepare novamente.'}}
 $destination=Test-OrganicStorefrontHostingerDestination $ProductsRoot
 if($destination.status -ne 'clear' -or $destination.version -cne $expectedVersion){return @{status='blocked';message='A raiz contém conflitos ou não pôde ser confirmada.'}}
 $root=[string]$destination.rootDirectory;$account=[string]$destination.account;$domain=[string]$destination.domain
 if($root.TrimEnd('/') -cne ('/home/'+$account+'/domains/'+$domain+'/public_html')){return @{status='blocked';message='A raiz não corresponde ao mapeamento de upload conhecido.'}}
 $folder=Join-Path (Join-Path (Get-CanonicalExistingPath $ProductsRoot) 'trafego-organico-vitrines') ('version-'+$expectedVersion)
 $manifest=[IO.File]::ReadAllText((Join-Path $folder 'manifest.json'),[Text.Encoding]::UTF8)|ConvertFrom-Json
 $files=@($manifest.files);$names=[Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
 foreach($file in $files){if([string]$file.name -cnotmatch '^(index\.html|image-[a-f0-9]{64}\.webp)$' -or -not $names.Add([string]$file.name)){return @{status='blocked';message='Manifesto inválido.'}}}
 if(@($files|Where-Object {$_.name -ceq 'index.html'}).Count -ne 1){return @{status='blocked';message='Homepage ausente ou ambígua.'}}
 $ordered=@($files|Where-Object {$_.name -cne 'index.html'})+@($files|Where-Object {$_.name -ceq 'index.html'})
 $again=Get-OrganicLatestStorefrontCandidate $ProductsRoot
 if($again.status -ne 'present' -or $again.version -cne $expectedVersion){return @{status='blocked';message='A homepage mudou durante a preparação.'}}
 return @{status='prepared';version=$expectedVersion;domain=$domain;account=$account;rootDirectory=$root;directory='';files=@($ordered|ForEach-Object {@{name=[string]$_.name;sizeBytes=[long]$_.bytes}});checkedAtUtc=$destination.checkedAtUtc;message='Destino conferido; evite outros envios durante a publicação.'}
}
