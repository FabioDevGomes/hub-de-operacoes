function Save-HubAgentIngredientsCopy {
    param([object]$Payload,[string]$ProductsRoot)
    $id=[string]$Payload.id_tarefa;$delivery=[string]$Payload.id_entrega;$attempt=0
    $title=[string]$Payload.titulo;$body=[string]$Payload.texto
    if($id -cnotmatch '^tarefa-[a-f0-9]{32}$' -or $delivery -cnotmatch '^[a-zA-Z0-9_-]{1,100}$' -or -not [int]::TryParse([string]$Payload.tentativa,[ref]$attempt) -or [string]::IsNullOrWhiteSpace($title) -or [string]::IsNullOrWhiteSpace($body) -or $title.Length -gt 200 -or $body.Length -gt 1200){throw 'Informe o título e o texto da seção.'}
    $title=$title.Trim();$body=$body.Trim()
    $current=Get-HubAgentTaskResponse -Payload @{id_tarefa=$id} -ProductsRoot $ProductsRoot
    if($current.solicitacao.tipo -cne 'presell_robusta_mvp' -or $current.solicitacao.id_entrega -cne $delivery -or $current.resposta.tentativa -ne $attempt -or $null -eq $current.preview){throw 'A página mudou; atualize a prévia e tente novamente.'}
    $html=[string]$current.preview.html
    $pattern='(<section class="ingredients-section"><div class="container section">)<h2(?: data-copy-approved="user")?>[^<]*</h2><p class="ingredients-lead"(?: data-copy-approved="user")?>[^<]*</p>'
    $matches=[regex]::Matches($html,$pattern)
    if($matches.Count -ne 1){throw 'A seção de ingredientes não é compatível com este editor.'}
    $replacement=$matches[0].Groups[1].Value+'<h2 data-copy-approved="user">'+[Net.WebUtility]::HtmlEncode($title)+'</h2><p class="ingredients-lead" data-copy-approved="user">'+[Net.WebUtility]::HtmlEncode($body)+'</p>'
    $html=$html.Remove($matches[0].Index,$matches[0].Length).Insert($matches[0].Index,$replacement)
    if([Text.Encoding]::UTF8.GetByteCount($html) -gt 1500000){throw 'HTML excede o limite da prévia.'}
    $root=Get-HubAgentTaskRoot $ProductsRoot;$task=Get-CanonicalExistingPath (Join-Path $root $id)
    if(-not (Test-PathWithinDirectory -Path $task -Directory $root)){throw 'Tarefa fora da raiz.'}
    $number=$attempt+1;if($number -gt 999){throw 'Limite de versões atingido.'};$newName='tentativa-{0:D2}' -f $number;$dest=Join-Path $task $newName
    if(Test-Path -LiteralPath $dest){throw 'A página mudou; atualize a prévia e tente novamente.'}
    $temp=Join-Path $task ('.tmp-'+[guid]::NewGuid().ToString('N').Substring(0,8));$output=Join-Path $temp 'arquivos';[IO.Directory]::CreateDirectory($output)|Out-Null
    $assets=[System.Collections.Generic.List[object]]::new()
    foreach($asset in $current.resposta.arquivos){$rel=[string]$asset.caminho;$prefix=('tentativa-{0:D2}/arquivos/' -f $attempt);$name=$rel.Substring($prefix.Length);if($name.Contains('/')){throw 'Arquivos em subpastas ainda não são compatíveis com este editor.'};$input=Join-Path $task ($rel.Replace('/',[IO.Path]::DirectorySeparatorChar));[IO.File]::Copy($input,(Join-Path $output $name),$false);$assets.Add([pscustomobject]@{tipo=$asset.tipo;caminho=($newName+'/arquivos/'+$name)})}
    $htmlEntry=@($assets|Where-Object {$_.tipo -ceq 'html'});if($htmlEntry.Count -ne 1){throw 'HTML de origem inválido.'}
    $name=([string]$htmlEntry[0].caminho).Substring(($newName+'/arquivos/').Length);[IO.File]::WriteAllText((Join-Path $output $name),$html,[Text.UTF8Encoding]::new($false))
    $response=$current.resposta;$response.tentativa=$number;$response.respondida_em=[DateTime]::UtcNow.ToString('o');$response.resumo='Textos da seção de ingredientes salvos e aprovados pelo usuário para copy.';$response.arquivos=@($assets.ToArray())
    $approval=[pscustomobject]@{validado_pelo_usuario=$true;titulo=$title;texto=$body;validado_em=[DateTime]::UtcNow.ToString('o')}
    if($null -eq $response.dados){$response|Add-Member -NotePropertyName dados -NotePropertyValue ([pscustomobject]@{}) -Force}
    $response.dados|Add-Member -NotePropertyName copy_ingredientes_aprovada -NotePropertyValue $approval -Force
    [IO.File]::WriteAllText((Join-Path $temp 'resposta.json'),($response|ConvertTo-Json -Depth 30),[Text.UTF8Encoding]::new($false));[IO.Directory]::Move($temp,$dest)
    return Get-HubAgentTaskResponse -Payload @{id_tarefa=$id;tentativa=$number} -ProductsRoot $ProductsRoot
}

function Save-HubAgentProductCopy {
    param([object]$Payload,[string]$ProductsRoot)
    $id=[string]$Payload.id_tarefa;$delivery=[string]$Payload.id_entrega;$attempt=0
    $title=[string]$Payload.titulo;$subtitle=[string]$Payload.subtitulo;$body=[string]$Payload.texto
    if($id -cnotmatch '^tarefa-[a-f0-9]{32}$' -or $delivery -cnotmatch '^[a-zA-Z0-9_-]{1,100}$' -or -not [int]::TryParse([string]$Payload.tentativa,[ref]$attempt) -or [string]::IsNullOrWhiteSpace($title) -or [string]::IsNullOrWhiteSpace($body) -or $title.Length -gt 200 -or $subtitle.Length -gt 200 -or $body.Length -gt 2000){throw 'Informe o título e o texto da seção.'}
    $title=$title.Trim();$subtitle=$subtitle.Trim();$body=$body.Trim()
    $current=Get-HubAgentTaskResponse -Payload @{id_tarefa=$id} -ProductsRoot $ProductsRoot
    if($current.solicitacao.tipo -cne 'presell_robusta_mvp' -or $current.solicitacao.id_entrega -cne $delivery -or $current.resposta.tentativa -ne $attempt -or $null -eq $current.preview){throw 'A página mudou; atualize a prévia e tente novamente.'}
    $html=[string]$current.preview.html
    $headPattern='<h2(?: data-copy-approved="user")?>[^<]*</h2>(?=<div class="info-split">)'
    $panelPattern='<div class="info-panel">(?s:.*?)</div>'
    $head=[regex]::Matches($html,$headPattern);$panel=[regex]::Matches($html,$panelPattern)
    if($head.Count -ne 1 -or $panel.Count -ne 1){throw 'A seção de informações do produto não é compatível com este editor.'}
    $heading=if($subtitle){'<h3 data-copy-approved="user">'+[Net.WebUtility]::HtmlEncode($subtitle)+'</h3>'}else{'<h3 data-copy-approved="user" hidden></h3>'}
    $replacement='<div class="info-panel">'+$heading+'<div class="product-copy" data-copy-approved="user"><p>'+[Net.WebUtility]::HtmlEncode($body).Replace("
",'<br>').Replace("
",'<br>')+'</p></div></div>'
    $html=$html.Remove($panel[0].Index,$panel[0].Length).Insert($panel[0].Index,$replacement)
    $head=[regex]::Match($html,$headPattern);$html=$html.Remove($head.Index,$head.Length).Insert($head.Index,('<h2 data-copy-approved="user">'+[Net.WebUtility]::HtmlEncode($title)+'</h2>'))
    if([Text.Encoding]::UTF8.GetByteCount($html) -gt 1500000){throw 'HTML excede o limite da prévia.'}
    $root=Get-HubAgentTaskRoot $ProductsRoot;$task=Get-CanonicalExistingPath (Join-Path $root $id)
    if(-not (Test-PathWithinDirectory -Path $task -Directory $root)){throw 'Tarefa fora da raiz.'}
    $number=$attempt+1;if($number -gt 999){throw 'Limite de versões atingido.'};$newName='tentativa-{0:D2}' -f $number;$dest=Join-Path $task $newName
    if(Test-Path -LiteralPath $dest){throw 'A página mudou; atualize a prévia e tente novamente.'}
    $temp=Join-Path $task ('.tmp-'+[guid]::NewGuid().ToString('N').Substring(0,8));$output=Join-Path $temp 'arquivos';[IO.Directory]::CreateDirectory($output)|Out-Null
    $assets=[System.Collections.Generic.List[object]]::new()
    foreach($asset in $current.resposta.arquivos){$rel=[string]$asset.caminho;$prefix=('tentativa-{0:D2}/arquivos/' -f $attempt);$name=$rel.Substring($prefix.Length);if($name.Contains('/')){throw 'Arquivos em subpastas ainda não são compatíveis com este editor.'};$input=Join-Path $task ($rel.Replace('/',[IO.Path]::DirectorySeparatorChar));[IO.File]::Copy($input,(Join-Path $output $name),$false);$assets.Add([pscustomobject]@{tipo=$asset.tipo;caminho=($newName+'/arquivos/'+$name)})}
    $htmlEntry=@($assets|Where-Object {$_.tipo -ceq 'html'});if($htmlEntry.Count -ne 1){throw 'HTML de origem inválido.'}
    $name=([string]$htmlEntry[0].caminho).Substring(($newName+'/arquivos/').Length);[IO.File]::WriteAllText((Join-Path $output $name),$html,[Text.UTF8Encoding]::new($false))
    $response=$current.resposta;$response.tentativa=$number;$response.respondida_em=[DateTime]::UtcNow.ToString('o');$response.resumo='Textos de informações do produto salvos e aprovados pelo usuário para copy.';$response.arquivos=@($assets.ToArray())
    $approval=[pscustomobject]@{validado_pelo_usuario=$true;titulo=$title;subtitulo=$subtitle;texto=$body;validado_em=[DateTime]::UtcNow.ToString('o')}
    if($null -eq $response.dados){$response|Add-Member -NotePropertyName dados -NotePropertyValue ([pscustomobject]@{}) -Force}
    $response.dados|Add-Member -NotePropertyName copy_produto_aprovada -NotePropertyValue $approval -Force
    [IO.File]::WriteAllText((Join-Path $temp 'resposta.json'),($response|ConvertTo-Json -Depth 30),[Text.UTF8Encoding]::new($false));[IO.Directory]::Move($temp,$dest)
    return Get-HubAgentTaskResponse -Payload @{id_tarefa=$id;tentativa=$number} -ProductsRoot $ProductsRoot
}

function Save-HubAgentIntroCopy {
    param([object]$Payload,[string]$ProductsRoot)
    $id=[string]$Payload.id_tarefa;$delivery=[string]$Payload.id_entrega;$attempt=0
    $title=[string]$Payload.titulo;$body=[string]$Payload.texto
    if($id -cnotmatch '^tarefa-[a-f0-9]{32}$' -or $delivery -cnotmatch '^[a-zA-Z0-9_-]{1,100}$' -or -not [int]::TryParse([string]$Payload.tentativa,[ref]$attempt) -or [string]::IsNullOrWhiteSpace($title) -or [string]::IsNullOrWhiteSpace($body) -or $title.Length -gt 200 -or $body.Length -gt 1200){throw 'Informe o título e o texto da seção.'}
    $title=$title.Trim();$body=$body.Trim()
    $current=Get-HubAgentTaskResponse -Payload @{id_tarefa=$id} -ProductsRoot $ProductsRoot
    if($current.solicitacao.tipo -cne 'presell_robusta_mvp' -or $current.solicitacao.id_entrega -cne $delivery -or $current.resposta.tentativa -ne $attempt -or $null -eq $current.preview){throw 'A página mudou; atualize a prévia e tente novamente.'}
    $html=[string]$current.preview.html
    $pattern='(<section class="intro"><div class="container section">)<h2(?: data-copy-approved="user")?>[^<]*</h2><p(?: class="intro-copy" data-copy-approved="user")?>[^<]*</p>(?:<p>[^<]*</p>)*(?=<picture>|<img)'
    $matches=[regex]::Matches($html,$pattern)
    if($matches.Count -ne 1){throw 'A seção de introdução não é compatível com este editor.'}
    $replacement=$matches[0].Groups[1].Value+'<h2 data-copy-approved="user">'+[Net.WebUtility]::HtmlEncode($title)+'</h2><p class="intro-copy" data-copy-approved="user">'+[Net.WebUtility]::HtmlEncode($body)+'</p>'
    $html=$html.Remove($matches[0].Index,$matches[0].Length).Insert($matches[0].Index,$replacement)
    if([Text.Encoding]::UTF8.GetByteCount($html) -gt 1500000){throw 'HTML excede o limite da prévia.'}
    $root=Get-HubAgentTaskRoot $ProductsRoot;$task=Get-CanonicalExistingPath (Join-Path $root $id)
    if(-not (Test-PathWithinDirectory -Path $task -Directory $root)){throw 'Tarefa fora da raiz.'}
    $number=$attempt+1;if($number -gt 999){throw 'Limite de versões atingido.'};$newName='tentativa-{0:D2}' -f $number;$dest=Join-Path $task $newName
    if(Test-Path -LiteralPath $dest){throw 'A página mudou; atualize a prévia e tente novamente.'}
    $temp=Join-Path $task ('.tmp-'+[guid]::NewGuid().ToString('N').Substring(0,8));$output=Join-Path $temp 'arquivos';[IO.Directory]::CreateDirectory($output)|Out-Null
    $assets=[System.Collections.Generic.List[object]]::new()
    foreach($asset in $current.resposta.arquivos){$rel=[string]$asset.caminho;$prefix=('tentativa-{0:D2}/arquivos/' -f $attempt);$name=$rel.Substring($prefix.Length);if($name.Contains('/')){throw 'Arquivos em subpastas ainda não são compatíveis com este editor.'};$input=Join-Path $task ($rel.Replace('/',[IO.Path]::DirectorySeparatorChar));[IO.File]::Copy($input,(Join-Path $output $name),$false);$assets.Add([pscustomobject]@{tipo=$asset.tipo;caminho=($newName+'/arquivos/'+$name)})}
    $htmlEntry=@($assets|Where-Object {$_.tipo -ceq 'html'});if($htmlEntry.Count -ne 1){throw 'HTML de origem inválido.'}
    $name=([string]$htmlEntry[0].caminho).Substring(($newName+'/arquivos/').Length);[IO.File]::WriteAllText((Join-Path $output $name),$html,[Text.UTF8Encoding]::new($false))
    $response=$current.resposta;$response.tentativa=$number;$response.respondida_em=[DateTime]::UtcNow.ToString('o');$response.resumo='Textos da introdução salvos e aprovados pelo usuário para copy.';$response.arquivos=@($assets.ToArray())
    $approval=[pscustomobject]@{validado_pelo_usuario=$true;titulo=$title;texto=$body;validado_em=[DateTime]::UtcNow.ToString('o')}
    if($null -eq $response.dados){$response|Add-Member -NotePropertyName dados -NotePropertyValue ([pscustomobject]@{}) -Force}
    $response.dados|Add-Member -NotePropertyName copy_introducao_aprovada -NotePropertyValue $approval -Force
    [IO.File]::WriteAllText((Join-Path $temp 'resposta.json'),($response|ConvertTo-Json -Depth 30),[Text.UTF8Encoding]::new($false));[IO.Directory]::Move($temp,$dest)
    return Get-HubAgentTaskResponse -Payload @{id_tarefa=$id;tentativa=$number} -ProductsRoot $ProductsRoot
}

