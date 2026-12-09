function Save-HubAgentReviewImage {
    param([object]$Payload,[string]$ProductsRoot)
    $id=[string]$Payload.id_tarefa; $delivery=[string]$Payload.id_entrega; $index=0; $attempt=0
    if($id -cnotmatch '^tarefa-[a-f0-9]{32}$' -or $delivery -cnotmatch '^[a-zA-Z0-9_-]{1,100}$' -or -not [int]::TryParse([string]$Payload.indice,[ref]$index) -or $index -lt 0 -or $index -gt 2 -or -not [int]::TryParse([string]$Payload.tentativa,[ref]$attempt)){throw 'Dados da imagem inválidos.'}
    $data=[string]$Payload.imagem
    if($data.Length -gt 2800000 -or $data -cnotmatch '^data:image/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$'){throw 'Imagem inválida ou muito grande.'}
    $format=$Matches[1];try {$bytes=[Convert]::FromBase64String($Matches[2])} catch {throw 'Imagem inválida.'}
    if($bytes.Length -lt 12 -or $bytes.Length -gt 2000000){throw 'Imagem inválida ou muito grande.'}
    $valid=switch($format){'jpeg' {$bytes[0] -eq 255 -and $bytes[1] -eq 216 -and $bytes[$bytes.Length-2] -eq 255 -and $bytes[$bytes.Length-1] -eq 217} 'png' {$bytes[0] -eq 137 -and $bytes[1] -eq 80 -and $bytes[2] -eq 78 -and $bytes[3] -eq 71} 'webp' {[Text.Encoding]::ASCII.GetString($bytes,0,4) -ceq 'RIFF' -and [Text.Encoding]::ASCII.GetString($bytes,8,4) -ceq 'WEBP'}}
    if(-not $valid){throw 'O conteúdo não corresponde ao formato da imagem.'}
    $current=Get-HubAgentTaskResponse -Payload @{id_tarefa=$id} -ProductsRoot $ProductsRoot
    if($current.solicitacao.tipo -cne 'presell_robusta_mvp' -or $current.solicitacao.id_entrega -cne $delivery -or $current.resposta.tentativa -ne $attempt -or $null -eq $current.preview){throw 'A página mudou; atualize a prévia e tente novamente.'}
    $html=[string]$current.preview.html
    $cards=[regex]::Matches($html,'<article class="review-card">(?s:.*?)</article>')
    if($cards.Count -ne 3){throw 'Esta página não possui três cartões de opiniões compatíveis.'}
    $card=$cards[$index].Value;$oldImage=$null
    if($card -match '<img class="review-upload-image" src="(op[123]-[a-f0-9]+\.(?:jpg|png|webp))"'){$oldImage=$Matches[1]}
    $card=[regex]::Replace($card,'<img class="review-upload-image"[^>]*>','')
    $ext=if($format -ceq 'jpeg'){'jpg'}else{$format};$filename='op'+($index+1)+'-'+[guid]::NewGuid().ToString('N').Substring(0,8)+'.'+$ext
    $image='<img class="review-upload-image" src="'+$filename+'" alt="Imagem ilustrativa da opinião">'
    $html=$html.Remove($cards[$index].Index,$cards[$index].Length).Insert($cards[$index].Index,$card.Replace('<article class="review-card">','<article class="review-card">'+$image))
    if($html -notmatch 'review-upload-image\{'){ $html=$html.Replace('</style>','.review-upload-image{display:block;width:calc(100% + 44px);height:180px;object-fit:cover;margin:-22px -22px 6px;max-width:none}@media(max-width:700px){.review-upload-image{height:200px}}</style>') }
    if([Text.Encoding]::UTF8.GetByteCount($html) -gt 1500000){throw 'HTML excede o limite da prévia.'}
    $root=Get-HubAgentTaskRoot $ProductsRoot;$task=Get-CanonicalExistingPath (Join-Path $root $id)
    if(-not (Test-PathWithinDirectory -Path $task -Directory $root)){throw 'Tarefa fora da raiz.'}
    $number=$attempt+1;if($number -gt 999){throw 'Limite de versões atingido.'}
    $newName='tentativa-{0:D2}' -f $number;$dest=Join-Path $task $newName
    if(Test-Path -LiteralPath $dest){throw 'A página mudou; atualize a prévia e tente novamente.'}
    $temp=Join-Path $task ('.tmp-'+[guid]::NewGuid().ToString('N').Substring(0,8));$output=Join-Path $temp 'arquivos'
    [IO.Directory]::CreateDirectory($output)|Out-Null
    $assets=[System.Collections.Generic.List[object]]::new();$imageTotal=$bytes.Length
    foreach($asset in $current.resposta.arquivos){
        $rel=[string]$asset.caminho;$prefix=('tentativa-{0:D2}/arquivos/' -f $attempt);$name=$rel.Substring($prefix.Length)
        if($name.Contains('/')){throw 'Arquivos em subpastas ainda não são compatíveis com este editor.'};if($name -eq $oldImage){continue}
        $input=Join-Path $task ($rel.Replace('/',[IO.Path]::DirectorySeparatorChar));[IO.File]::Copy($input,(Join-Path $output $name),$false)
        if($asset.tipo -ceq 'imagem'){$imageTotal+=(Get-Item -LiteralPath $input).Length;if($imageTotal -gt 10000000){throw 'Imagens excedem o limite da prévia.'}}
        $assets.Add([pscustomobject]@{tipo=$asset.tipo;caminho=($newName+'/arquivos/'+$name)})
    }
    $htmlEntry=@($assets|Where-Object {$_.tipo -ceq 'html'})
    if($htmlEntry.Count -ne 1){throw 'HTML de origem inválido.'}
    $htmlName=([string]$htmlEntry[0].caminho).Substring(($newName+'/arquivos/').Length)
    [IO.File]::WriteAllText((Join-Path $output $htmlName),$html,[Text.UTF8Encoding]::new($false))
    [IO.File]::WriteAllBytes((Join-Path $output $filename),$bytes)
    $assets.Add([pscustomobject]@{tipo='imagem';caminho=($newName+'/arquivos/'+$filename)})
    $response=$current.resposta;$response.tentativa=$number;$response.respondida_em=[DateTime]::UtcNow.ToString('o');$response.resumo='Imagem ilustrativa de opinião atualizada no Hub.';$response.arquivos=@($assets.ToArray())
    [IO.File]::WriteAllText((Join-Path $temp 'resposta.json'),($response|ConvertTo-Json -Depth 30),[Text.UTF8Encoding]::new($false))
    [IO.Directory]::Move($temp,$dest)
    return Get-HubAgentTaskResponse -Payload @{id_tarefa=$id;tentativa=$number} -ProductsRoot $ProductsRoot
}
