function Get-OrganicDirectory {
    param([string]$ProductsRoot,[string]$DeliveryId,[bool]$Create)
    if($DeliveryId -cnotmatch '^delivery-[A-Za-z0-9-]{1,100}$'){throw 'Identificação da entrega inválida.'}
    if(-not $ProductsRoot -or -not (Test-Path -LiteralPath $ProductsRoot -PathType Container)){throw 'Pasta de produtos indisponível.'}
    $root=Get-CanonicalExistingPath $ProductsRoot
    if($root.StartsWith('\\')){throw 'Rascunho indisponível em pasta de rede: não há garantia de gravação segura.'}
    $drive=[IO.DriveInfo]::new([IO.Path]::GetPathRoot($root))
    if($drive.DriveType -eq [IO.DriveType]::Network){throw 'Rascunho indisponível em unidade de rede.'}
    $dir=$root
    foreach($name in @('trafego-organico-rascunhos',$DeliveryId)){
        $dir=Join-Path $dir $name
        if(-not (Test-Path -LiteralPath $dir)){if(-not $Create){return $null}; [IO.Directory]::CreateDirectory($dir) | Out-Null}
        $item=Get-Item -LiteralPath $dir -Force
        if(-not $item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Pasta do rascunho insegura.'}
        $physical=Get-CanonicalExistingPath $dir
        if(-not $physical.StartsWith($root.TrimEnd('\')+'\',[StringComparison]::OrdinalIgnoreCase)){throw 'Pasta fora da raiz de produtos.'}
        $dir=$physical
    }
    return $dir
}
function Get-OrganicRevisions {
    param([string]$Directory)
    if(-not $Directory){return @()}
    $files=@(Get-ChildItem -LiteralPath $Directory -File | Where-Object {$_.Name -cmatch '^revision-[0-9]{10}-[a-f0-9]{32}\.json$'} | Sort-Object Name)
    $revisions=@(); foreach($file in $files){
        if($file.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Revisão insegura.'}
        $record=[IO.File]::ReadAllText($file.FullName,[Text.Encoding]::UTF8) | ConvertFrom-Json
        if($record.revision -cnotmatch '^[a-f0-9]{32}$' -or $file.Name -cnotmatch ('^revision-[0-9]{10}-'+$record.revision+'\.json$')){throw 'Revisão inválida.'}
        $revisions+=,$record
    };return $revisions
}
function Test-OrganicImage {
    param([byte[]]$Bytes)
    if($Bytes.Length -lt 30 -or $Bytes.Length -gt 500000 -or [Text.Encoding]::ASCII.GetString($Bytes,0,4) -cne 'RIFF' -or [Text.Encoding]::ASCII.GetString($Bytes,8,4) -cne 'WEBP' -or [BitConverter]::ToUInt32($Bytes,4)+8 -ne $Bytes.Length){throw 'Imagem WebP inválida ou acima de 500 KB.'}
    Add-Type -AssemblyName PresentationCore
    $memory=[IO.MemoryStream]::new($Bytes,$false)
    try {
        $decoder=[Windows.Media.Imaging.BitmapDecoder]::Create($memory,[Windows.Media.Imaging.BitmapCreateOptions]::PreservePixelFormat,[Windows.Media.Imaging.BitmapCacheOption]::OnLoad)
        if($decoder.Frames.Count -ne 1){throw 'Imagem inválida.'}
        $frame=$decoder.Frames[0]; $w=$frame.PixelWidth; $h=$frame.PixelHeight
        if($w -lt 1 -or $h -lt 1 -or $w -gt 800 -or $h -gt 800){throw 'Dimensões da imagem inválidas.'}
        $converted=[Windows.Media.Imaging.FormatConvertedBitmap]::new($frame,[Windows.Media.PixelFormats]::Bgra32,$null,0)
        $pixels=New-Object byte[] ($w*$h*4); $converted.CopyPixels($pixels,$w*4,0)
        return @{width=$w;height=$h;bytes=$Bytes.Length;format='webp'}
    } finally {$memory.Dispose()}
}
function Get-OrganicDraft {
    param([string]$ProductsRoot,[string]$DeliveryId)
    $dir=Get-OrganicDirectory $ProductsRoot $DeliveryId $false
    $list=@(Get-OrganicRevisions $dir)
    if(!$list.Count){return @{status='missing'}}
    $draft=$list[-1]
    if([string]$draft.deliveryId -cne $DeliveryId){throw 'Rascunho pertence a outra entrega.'}
    $missing=$false; $imageData=$null
    if($draft.image){
        if([string]$draft.image.id -cnotmatch '^[a-f0-9]{64}$'){throw 'Referência de imagem inválida.'}
        $file=Join-Path $dir ('image-'+$draft.image.id+'.webp')
        if(-not (Test-Path -LiteralPath $file -PathType Leaf)){$missing=$true}
        else {$item=Get-Item -LiteralPath $file -Force;if(($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $item.Length -gt 500000 -or $item.Length -lt 30){throw 'Imagem insegura.'};$bytes=[IO.File]::ReadAllBytes($file);$sha=[Security.Cryptography.SHA256]::Create();try{$hash=[BitConverter]::ToString($sha.ComputeHash($bytes)).Replace('-','').ToLowerInvariant()}finally{$sha.Dispose()};if($hash -cne $draft.image.id){$missing=$true}else{$imageData=[Convert]::ToBase64String($bytes)}}
    }
    return @{status='present';draft=$draft;imageMissing=$missing;imageData=$imageData}
}
function Save-OrganicDraft {
    param([string]$ProductsRoot,[object]$Payload)
    $id=[string]$Payload.deliveryId; $operation=[string]$Payload.operationId
    if($operation -cnotmatch '^[a-f0-9]{32}$'){throw 'Operação inválida.'}
    $description=[string]$Payload.description
    if($description.Length -gt 240){throw 'Descrição excede 240 caracteres.'}
    $expected=[string]$Payload.expectedRevision
    if($expected -and $expected -cnotmatch '^[a-f0-9]{32}$'){throw 'Revisão inválida.'}
    $dir=Get-OrganicDirectory $ProductsRoot $id $true
    $lockPath=Join-Path $dir 'draft.lock'
    if((Test-Path -LiteralPath $lockPath) -and ((Get-Item -LiteralPath $lockPath -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Bloqueio inseguro.'}
    $lock=[IO.File]::Open($lockPath,[IO.FileMode]::OpenOrCreate,[IO.FileAccess]::ReadWrite,[IO.FileShare]::None)
    try {
        $records=@(Get-OrganicRevisions $dir)
        $sha=[Security.Cryptography.SHA256]::Create()
        try {$payloadHash=[BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes(($Payload | ConvertTo-Json -Depth 10 -Compress)))).Replace('-','').ToLowerInvariant()} finally {$sha.Dispose()}
        foreach($r in $records){if($r.operationId -ceq $operation){if($r.payloadHash -cne $payloadHash){throw 'Operação repetida com dados diferentes.'};return @{status='replayed';revision=$r.revision}}}
        $latest=if($records.Count){$records[-1]}else{$null}
        if(($latest -and [string]$latest.deliveryId -cne $id) -or (($latest -and $latest.revision -cne $expected) -or (-not $latest -and $expected))){return @{status='conflict'}}
        $selection='undecided'
        if($latest -and $latest.PSObject.Properties.Name -contains 'storefrontSelection') { $selection=[string]$latest.storefrontSelection }
        if($Payload.PSObject.Properties.Name -contains 'storefrontSelection') { $selection=[string]$Payload.storefrontSelection; if($selection -cnotin @('undecided','included','excluded')) { throw 'Seleção da vitrine inválida.' } }
        $image=$null
        if($Payload.image.mode -ceq 'keep'){
            if(-not $latest -or -not $latest.image -or $Payload.image.id -cne $latest.image.id){throw 'Referência de imagem inválida.'}
            $current=Get-OrganicDraft $ProductsRoot $id;if($current.imageMissing){throw 'A imagem salva está indisponível.'};$image=$latest.image
        } elseif($Payload.image.mode -ceq 'new'){
            try {$bytes=[Convert]::FromBase64String([string]$Payload.image.data)}catch{throw 'Imagem inválida.'}
            $info=Test-OrganicImage $bytes
            if($info.width -ne [int]$Payload.image.width -or $info.height -ne [int]$Payload.image.height -or $info.bytes -ne [int]$Payload.image.bytes){throw 'Metadados da imagem não correspondem ao arquivo.'}
            $sha=[Security.Cryptography.SHA256]::Create();try{$hash=[BitConverter]::ToString($sha.ComputeHash($bytes)).Replace('-','').ToLowerInvariant()}finally{$sha.Dispose()}
            $image=@{id=$hash;width=$info.width;height=$info.height;bytes=$info.bytes;format='webp'}
            $imagePath=Join-Path $dir ('image-'+$hash+'.webp')
            if(Test-Path -LiteralPath $imagePath){$item=Get-Item -LiteralPath $imagePath -Force;if(($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $item.Length -ne $bytes.Length){throw 'Arquivo de imagem existente inválido.'};$sha=[Security.Cryptography.SHA256]::Create();try{$oldHash=[BitConverter]::ToString($sha.ComputeHash([IO.File]::ReadAllBytes($imagePath))).Replace('-','').ToLowerInvariant()}finally{$sha.Dispose()};if($oldHash -cne $hash){throw 'Arquivo de imagem existente inválido.'}}
            else {$tmp=Join-Path $dir ('image-tmp-'+[guid]::NewGuid().ToString('N'));$f=[IO.File]::Open($tmp,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None);try{$f.Write($bytes,0,$bytes.Length);$f.Flush($true)}finally{$f.Dispose()};[IO.File]::Move($tmp,$imagePath)}
        } elseif($Payload.image.mode -cne 'none'){throw 'Estado de imagem inválido.'}
        $revision=[guid]::NewGuid().ToString('N'); $number=$records.Count+1
        $record=@{schema=1;deliveryId=$id;revision=$revision;operationId=$operation;payloadHash=$payloadHash;description=$description;image=$image;storefrontSelection=$selection;savedAt=[DateTime]::UtcNow.ToString('o')}
        $content=[Text.UTF8Encoding]::new($false).GetBytes(($record | ConvertTo-Json -Depth 10 -Compress))
        $temp=Join-Path $dir ('revision-tmp-'+[guid]::NewGuid().ToString('N'))
        $f=[IO.File]::Open($temp,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None);try{$f.Write($content,0,$content.Length);$f.Flush($true)}finally{$f.Dispose()}
        $final=Join-Path $dir ('revision-{0:d10}-{1}.json' -f $number,$revision);[IO.File]::Move($temp,$final)
        return @{status='saved';revision=$revision}
    } finally {$lock.Dispose()}
}
