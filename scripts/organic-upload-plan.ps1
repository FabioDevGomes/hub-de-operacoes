function Get-OrganicUploadPlan {
 param([string]$ProductsRoot,[object]$Payload)
 $id=[string]$Payload.deliveryId;$version=Get-OrganicReviewVersion $ProductsRoot $id
 if($version.status -ne 'present' -or $version.state -ne 'current'){return @{status='blocked';message='A versão orgânica não está confirmada.'}}
 if($version.manifest.schema -eq 2){return @{status='blocked';message='A publicação da página modal com subpastas ainda não está disponível.'}}
 $destination=Test-OrganicDestination $ProductsRoot $Payload
 if($destination.status -ne 'clear'){return @{status='blocked';message='O destino possui conflitos ou não pôde ser confirmado.'}}
 if($destination.version -cne $version.version){return @{status='blocked';message='A versão mudou durante a consulta.'}}
 $root=[string]$destination.rootDirectory;$account=[string]$destination.account;$domain=[string]$destination.domain
 $expected='/home/'+$account+'/domains/'+$domain+'/public_html'
 if($root.TrimEnd('/') -cne $expected){return @{status='blocked';message='A raiz do site não corresponde ao mapeamento de upload conhecido.'}}
 $ordered=@($version.manifest.files|Where-Object {$_.name -cne 'index.html'})+@($version.manifest.files|Where-Object {$_.name -ceq 'index.html'})
 if(@($ordered|Where-Object {$_.name -ceq 'index.html'}).Count -ne 1){return @{status='blocked';message='A página principal não foi identificada.'}}
 $latest=Get-OrganicReviewVersion $ProductsRoot $id
 if($latest.status -ne 'present' -or $latest.state -ne 'current' -or $latest.version -cne $version.version -or $latest.raw -cne $version.raw){return @{status='blocked';message='A versão mudou durante a preparação.'}}
 return @{status='prepared';version=$version.version;domain=$domain;account=$account;directory=$destination.directory;rootDirectory=$root;canonical=$version.canonical;title=$version.title;description=$version.description;files=@($ordered|ForEach-Object {@{name=[string]$_.name;sizeBytes=[long]$_.bytes}});checkedAtUtc=$destination.checkedAtUtc;publishEnabled=$true;message='Destino conferido. Evite outros envios para esta pasta durante a publicação.'}
}
