function Get-OrganicPreviewRoot {
 param([string]$ProductsRoot,[bool]$Create)
 if(-not $ProductsRoot -or -not (Test-Path -LiteralPath $ProductsRoot -PathType Container)){throw 'Pasta de produtos indisponível.'}
 $root=Get-CanonicalExistingPath $ProductsRoot
 if($root.StartsWith('\\') -or ([IO.DriveInfo]::new([IO.Path]::GetPathRoot($root))).DriveType -eq [IO.DriveType]::Network){throw 'Prévia indisponível em pasta de rede.'}
 $path=Join-Path $root 'trafego-organico-previas'
 if(-not(Test-Path -LiteralPath $path)){if(-not $Create){return $null};[IO.Directory]::CreateDirectory($path)|Out-Null}
 $item=Get-Item -LiteralPath $path -Force;if(-not $item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Pasta da prévia insegura.'}
 $path=Get-CanonicalExistingPath $path;if(-not $path.StartsWith($root.TrimEnd('\')+'\',[StringComparison]::OrdinalIgnoreCase)){throw 'Pasta fora da raiz.'};return $path
}
function New-OrganicStorefrontPreview {
 param([string]$ProductsRoot,[object]$Payload)
 $identity=Get-OrganicStorefrontIdentity $ProductsRoot; if($identity.status -notin @('missing','present')){throw 'Configuração da vitrine indisponível.'}
 $identityRevision=if($identity.status -eq 'present'){[string]$identity.identity.revision}else{''}
 $storeName=if($identity.status -eq 'present'){[string]$identity.identity.name}else{'Online storefront'}
 $intro=if($identity.status -eq 'present'){[string]$identity.identity.intro}else{''};$disclosure=if($identity.status -eq 'present'){[string]$identity.identity.disclosure}else{''}
 if(!$storeName.Trim() -or $storeName.Length -gt 120 -or $intro.Length -gt 1000 -or $disclosure.Length -gt 500 -or ($identityRevision -and $identityRevision -cnotmatch '^[a-f0-9]{32}$')){throw 'Configuração da vitrine inválida.'}
 $safeStoreName=[Net.WebUtility]::HtmlEncode($storeName);$safeIntro=[Net.WebUtility]::HtmlEncode($intro);$safeDisclosure=[Net.WebUtility]::HtmlEncode($disclosure)
 $items=@($Payload.deliveries);if(!$items.Count -or $items.Count -gt 1000){throw 'Informe entre 1 e 1000 entregas conferidas.'}
 $domain=Get-OrganicStorefrontConfig $ProductsRoot;if($domain.status -notin @('missing','present')){throw 'Domínio indisponível.'};$domainRevision=if($domain.status -eq 'present'){[string]$domain.config.revision}else{''};$addressObserved=@{}
 $seen=@{};$included=@();$observed=@()
 foreach($item in $items){
  $id=[string]$item.id;$name=[string]$item.name;$expected=[string]$item.revision
  if($id -cnotmatch '^delivery-[A-Za-z0-9-]{1,100}$' -or !$name.Trim() -or $name.Length -gt 200 -or ($expected -and $expected -cnotmatch '^[a-f0-9]{32}$') -or $seen.ContainsKey($id)){throw 'Lista de entregas inválida ou ambígua.'};$seen[$id]=$true
  $result=Get-OrganicDraft $ProductsRoot $id
  if($result.status -eq 'missing'){if($expected){throw 'Um rascunho mudou durante a preparação.'};$observed+=,@{id=$id;revision=''};continue}
  $draft=$result.draft;if($result.status -ne 'present' -or [string]$draft.deliveryId -cne $id -or [string]$draft.revision -cne $expected){throw 'Um rascunho mudou durante a preparação.'}
  $observed+=,@{id=$id;revision=$expected}
  if($draft.storefrontSelection -eq 'included'){
   if($result.imageMissing){throw 'Imagem de um produto incluído está indisponível ou corrompida.'}
   if($draft.image -and -not $result.imageData){throw 'Imagem de um produto incluído está indisponível.'}
   if($draft.image){$bytes=[Convert]::FromBase64String($result.imageData);$info=Test-OrganicImage $bytes;if($info.width -ne [int]$draft.image.width -or $info.height -ne [int]$draft.image.height){throw 'Imagem de um produto incluído está inconsistente.'}}
   $type=[string]$item.presellType;$url='';$address=Get-OrganicAddress $ProductsRoot $id;if($address.status -notin @('missing','present')){throw 'Endereço indisponível.'};$addressObserved[$id]=if($address.status -eq 'present'){[string]$address.address.revision}else{''};if($type -cin @('popup','robusta') -and $address.status -eq 'present' -and $domain.status -eq 'present'){ $a=$address.address;$c=$domain.config;$slug=[string]$a.slug;$hostName=[string]$c.domain;if($a.deliveryId -ceq $id -and $a.type -ceq $type -and $a.domain -ceq $hostName -and $a.account -ceq $c.account -and $hostName -cmatch '^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])$' -and !$hostName.Contains('..') -and $slug -cmatch '^[a-z0-9]+(?:-[a-z0-9]+)*$' -and $slug.Length -le 80){$url='https://'+$hostName+'/produtos/'+$slug+'/'} };$included+=,@{id=$id;name=$name;draft=$draft;imageData=$result.imageData;url=$url;addressRevision=$addressObserved[$id];presellType=$type}
  } elseif($draft.storefrontSelection -and $draft.storefrontSelection -notin @('excluded','undecided')){throw 'Seleção de produto desconhecida.'}
 }
 if(!$included.Count){throw 'Nenhum produto incluído. Marque e salve um produto antes de gerar a prévia.'}
 $root=Get-OrganicPreviewRoot $ProductsRoot $true;$version=[guid]::NewGuid().ToString('N');$stage=Join-Path $root ('stage-'+$version);[IO.Directory]::CreateDirectory($stage)|Out-Null
 $manifest=@();$cards=[Text.StringBuilder]::new()
 foreach($product in $included){
  $draft=$product.draft;$safeName=[Net.WebUtility]::HtmlEncode($product.name);$desc=[Net.WebUtility]::HtmlEncode([string]$draft.description);if(-not $desc.Trim()){$desc='Description not provided.'}
  $image='';if($draft.image){$hash=[string]$draft.image.id;if($hash -cnotmatch '^[a-f0-9]{64}$'){throw 'Identificação de imagem inválida.'};$filename='image-'+$hash+'.webp';$target=Join-Path $stage $filename;if(-not(Test-Path -LiteralPath $target)){[IO.File]::WriteAllBytes($target,[Convert]::FromBase64String($product.imageData))};$image='<img src="/api/organic/storefront/preview?version='+$version+'&amp;file='+$filename+'" alt="'+$safeName+'">'}else{$image='<span>Image not provided.</span>'}
  $link=if($product.url){'<a href="'+[Net.WebUtility]::HtmlEncode($product.url)+'" target="_blank" rel="noopener noreferrer">Open planned product page</a><p class="notice">Page availability has not been verified.</p>'}else{'<span class="notice">Product page address not yet available.</span>'};$null=$cards.Append('<article><div class="image">'+$image+'</div><div class="body"><h2>'+$safeName+'</h2><p>'+$desc+'</p>'+$link+'</div></article>')
  $manifest+=,@{deliveryId=$product.id;name=$product.name;draftRevision=[string]$draft.revision;imageId=if($draft.image){[string]$draft.image.id}else{$null};addressRevision=$product.addressRevision;presellType=$product.presellType}
 }
 $html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>'+$safeStoreName+'</title><style>*{box-sizing:border-box}body{margin:0;background:#f4f6f8;color:#17263a;font:16px system-ui,sans-serif}main{max-width:1100px;margin:auto;padding:30px 20px}header{margin-bottom:28px}.banner{background:#fff2c4;padding:12px;border-radius:8px}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,240px),1fr));gap:18px;align-items:start}article{min-width:0;background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 3px 14px #17263a12}.image{height:220px;background:#e8eef5;display:flex;align-items:center;justify-content:center;overflow:hidden}.image img{display:block;max-width:100%;max-height:100%;width:auto;height:auto;object-fit:contain}.body{padding:18px}.body h2{font-size:1.1rem;margin:0 0 10px}.body p{white-space:pre-wrap;overflow-wrap:anywhere}.notice{color:#52667c;font-size:.85rem}</style></head><body><main><header><h1>'+$safeStoreName+'</h1><p>'+$safeIntro+'</p><p class="banner">Composition preview. This page has not been published. Product destinations are planned and may not be available.</p></header><section class="grid">'+$cards.ToString()+'</section><footer><p>'+$safeDisclosure+'</p></footer></main></body></html>'
 [IO.File]::WriteAllText((Join-Path $stage 'index.html'),$html,[Text.UTF8Encoding]::new($false));[IO.File]::WriteAllText((Join-Path $stage 'manifest.json'),(@{schema=2;version=$version;createdAt=[DateTime]::UtcNow.ToString('o');products=$manifest;identityRevision=$identityRevision;domainRevision=$domainRevision}|ConvertTo-Json -Depth 10 -Compress),[Text.UTF8Encoding]::new($false))
 foreach($row in $observed){$again=Get-OrganicDraft $ProductsRoot $row.id;if(($again.status -eq 'missing' -and $row.revision) -or ($again.status -eq 'present' -and [string]$again.draft.revision -cne $row.revision) -or ($again.status -notin @('missing','present'))){throw 'Um rascunho mudou durante a preparação; a prévia não foi concluída.'};if($again.status -eq 'present' -and $again.draft.storefrontSelection -eq 'included' -and $again.imageMissing){throw 'Uma imagem ficou indisponível durante a preparação.'}}
 foreach($id in $addressObserved.Keys){$a=Get-OrganicAddress $ProductsRoot $id;$rev=if($a.status -eq 'present'){[string]$a.address.revision}elseif($a.status -eq 'missing'){''}else{throw 'Endereço indisponível.'};if($rev -cne $addressObserved[$id]){throw 'Um endereço mudou durante a preparação.'}};$domainAgain=Get-OrganicStorefrontConfig $ProductsRoot;$domainNow=if($domainAgain.status -eq 'present'){[string]$domainAgain.config.revision}elseif($domainAgain.status -eq 'missing'){''}else{throw 'Domínio indisponível.'};if($domainNow -cne $domainRevision){throw 'O domínio mudou durante a preparação.'}
 $identityAgain=Get-OrganicStorefrontIdentity $ProductsRoot;$againRevision=if($identityAgain.status -eq 'present'){[string]$identityAgain.identity.revision}elseif($identityAgain.status -eq 'missing'){''}else{throw 'Configuração indisponível.'};if($againRevision -cne $identityRevision){throw 'A configuração da vitrine mudou durante a preparação.'}
 [IO.Directory]::Move($stage,(Join-Path $root ('version-'+$version)));return @{status='created';version=$version;count=$included.Count}
}
function Read-OrganicStorefrontPreview {
 param([string]$ProductsRoot,[string]$Version,[string]$File)
 if($Version -cnotmatch '^[a-f0-9]{32}$' -or $File -cnotmatch '^(index\.html|image-[a-f0-9]{64}\.webp)$'){throw 'Prévia inválida.'}
 $root=Get-OrganicPreviewRoot $ProductsRoot $false;if(-not $root){throw 'Prévia indisponível.'};$folder=Join-Path $root ('version-'+$Version);$item=Get-Item -LiteralPath $folder -Force;if(-not $item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Prévia insegura.'};$physical=Get-CanonicalExistingPath $folder;if(-not $physical.StartsWith($root.TrimEnd('\')+'\',[StringComparison]::OrdinalIgnoreCase)){throw 'Prévia fora da raiz.'};$target=Join-Path $physical $File;$f=Get-Item -LiteralPath $target -Force;if($f.PSIsContainer -or ($f.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $f.Length -gt 2000000){throw 'Arquivo de prévia inválido.'};return @{bytes=[IO.File]::ReadAllBytes($target);type=if($File -eq 'index.html'){'text/html; charset=utf-8'}else{'image/webp'}}
}
