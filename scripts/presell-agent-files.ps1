. (Join-Path $PSScriptRoot 'clarity-settings.ps1')
Import-Module (Join-Path $PSScriptRoot '..\presell-engine\modules\Presell.Clarity.psm1') -Force
. (Join-Path $PSScriptRoot 'analytics-settings.ps1')
Import-Module (Join-Path $PSScriptRoot '..\presell-engine\modules\Presell.Analytics.psm1') -Force
# Operações locais da página-base. O servidor fornece os validadores de caminhos físicos.
function Get-AgentPreparedFingerprint {
    param([string]$Directory, [string]$ProductsRoot)
    $source = Resolve-SafeDestination $Directory
    if (-not (Test-Path -LiteralPath $source -PathType Container)) { throw 'A pasta preparada não foi encontrada.' }
    $root = Get-CanonicalExistingPath $ProductsRoot
    $physical = Get-CanonicalExistingPath $source
    if (-not (Test-PathWithinDirectory -Path $physical -Directory $root)) { throw 'A pasta preparada está fora da raiz de produtos.' }
    $item = Get-Item -LiteralPath $source -Force
    if (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0 -and -not [HubLocal.FileReparseTagReader]::IsCloudFilesReparsePoint($item.FullName)) { throw 'A pasta preparada não pode ser um link.' }
    $entries = @(Get-ChildItem -LiteralPath $source -Recurse -Force)
    if (@($entries | Where-Object { ($_.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0 -and -not [HubLocal.FileReparseTagReader]::IsCloudFilesReparsePoint($_.FullName) }).Count) { throw 'A página preparada contém links.' }
    $files = @($entries | Where-Object { -not $_.PSIsContainer } | Sort-Object FullName)
    if ($files.Count -lt 1 -or $files.Count -gt 200) { throw 'Quantidade de arquivos inválida na página preparada.' }
    $prefix = $source.TrimEnd('\') + '\'
    $snapshot = @($files | ForEach-Object { [PSCustomObject]@{ path=$_.FullName.Substring($prefix.Length).Replace('\','/'); hash=(Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash } })
    $bytes = [Text.Encoding]::UTF8.GetBytes((ConvertTo-Json -InputObject @($snapshot) -Depth 10 -Compress))
    $sha = [Security.Cryptography.SHA256]::Create()
    try { return [BitConverter]::ToString($sha.ComputeHash($bytes)).Replace('-','') } finally { $sha.Dispose() }
}
function Get-AgentPagePlan {
    param([object]$Payload, [string]$ProductsRoot)
    $source = Resolve-SafeDestination ([string]$Payload.sourceDirectory)
    if (-not (Test-Path -LiteralPath $source -PathType Container)) { throw 'A pasta da página-base não foi encontrada.' }
    $root = Get-CanonicalExistingPath $ProductsRoot
    $physicalSource = Get-CanonicalExistingPath $source
    $parent = Get-CanonicalExistingPath (Split-Path -Parent $source)
    if (-not (Test-PathWithinDirectory -Path $parent -Directory $root) -or -not (Test-PathWithinDirectory -Path $physicalSource -Directory $parent)) { throw 'A página-base precisa estar dentro da pasta física deste produto.' }
    $sourceItem = Get-Item -LiteralPath $source -Force
    if (($sourceItem.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0 -and -not [HubLocal.FileReparseTagReader]::IsCloudFilesReparsePoint($sourceItem.FullName)) { throw 'A página-base não pode ser um link.' }
    $entries = @(Get-ChildItem -LiteralPath $source -Recurse -Force)
    if (@($entries | Where-Object { ($_.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0 -and -not [HubLocal.FileReparseTagReader]::IsCloudFilesReparsePoint($_.FullName) }).Count) { throw 'A página-base contém links; eles não podem ser copiados.' }
    $files = @($entries | Where-Object { -not $_.PSIsContainer } | Sort-Object FullName)
    if ($files.Count -lt 1 -or $files.Count -gt 200) { throw 'A página-base precisa conter entre 1 e 200 arquivos.' }
    $prefix = $source.TrimEnd('\') + '\'
    $paths = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
    $snapshot = [Collections.Generic.List[object]]::new()
    foreach ($file in $files) {
        $relative = $file.FullName.Substring($prefix.Length).Replace('\','/')
        if ($relative -match '(^|/)\.' -or $relative -match '[\\:?*"<>|#%\x00-\x1f]') { throw 'A página-base contém nome de arquivo incompatível com a hospedagem.' }
        if ($file.Extension.ToLowerInvariant() -notin @('.html','.htm','.css','.js','.mjs','.json','.png','.jpg','.jpeg','.webp','.avif','.gif','.svg','.ico','.woff','.woff2','.ttf','.otf','.txt','.xml','.webmanifest','.pdf')) { throw "Tipo de arquivo não permitido: $relative" }
        $publishPath = $relative
        if ($relative -match '^(?i:assets)/(.+)$') {
            if ($Matches[1].Contains('/')) { throw 'Assets não podem conter subpastas.' }
            $publishPath = $Matches[1]
        }
        if (-not $paths.Add($publishPath)) { throw "Dois arquivos seriam publicados no mesmo caminho: $publishPath" }
        $snapshot.Add([PSCustomObject]@{ path=$relative; hash=(Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash })
    }
    $indexPath = Join-Path $source 'index.html'
    if (-not (Test-Path -LiteralPath $indexPath -PathType Leaf)) { throw 'A página-base precisa ter index.html na raiz.' }
    $utf8 = [Text.UTF8Encoding]::new($false, $true)
    $html = $utf8.GetString([IO.File]::ReadAllBytes($indexPath))
    $claritySettings = Read-ClaritySettings $ProductsRoot
    if ($null -ne $Payload.clarity) {
        if ($Payload.clarity.enabled -isnot [bool] -or $Payload.clarity.projectId -isnot [string] -or $Payload.clarity.enabled -ne $claritySettings.enabled -or [string]$Payload.clarity.projectId -cne [string]$claritySettings.projectId) { throw 'A configuração do Clarity mudou desde a Request. Gere uma nova Request FDP.' }
    }
    $null = Set-PresellClarityTag -Html $html -Enabled $claritySettings.enabled -ProjectId $claritySettings.projectId
    $analyticsSettings = Read-AnalyticsSettings $ProductsRoot
    if($null -ne $Payload.analytics -and ($Payload.analytics.enabled -ne $analyticsSettings.enabled -or [string]$Payload.analytics.measurementId -cne [string]$analyticsSettings.measurementId)){throw 'A configuração do Analytics mudou desde a Request. Gere uma nova Request FDP.'}
    $null = Set-PresellAnalyticsTag -Html $html -Enabled $analyticsSettings.enabled -MeasurementId $analyticsSettings.measurementId
    $framing = $Payload.framing
    $framingModelHash = $null
    if ($null -ne $framing) {
        # O modelo compartilhado é a única fonte de regras para a camada criada pelo Hub.
        $styles = [Collections.Generic.List[string]]::new()
        foreach ($block in [regex]::Matches($html, '(?is)<style\b[^>]*>(.*?)</style\s*>')) { $styles.Add($block.Groups[1].Value) }
        foreach ($styleFile in @($files | Where-Object { $_.Extension -ieq '.css' })) { $styles.Add($utf8.GetString([IO.File]::ReadAllBytes($styleFile.FullName))) }
        foreach ($sheet in $styles) {
            $cleanCss = [regex]::Replace($sheet, '(?s)/\*.*?\*/', '')
            if ($cleanCss -match '(?i)\.hub-framing-image(?![a-z0-9_-])') { throw 'A página-base contém estilos próprios de enquadramento. Remova as regras .hub-framing-image para usar o modelo compartilhado do Hub.' }
        }
        $modelPath=Join-Path $PSScriptRoot '..\src\copy-ficha\presell-framing-model.css'
        if (-not (Test-Path -LiteralPath $modelPath -PathType Leaf)) { throw 'Modelo compartilhado de enquadramento não encontrado.' }
        $framingModelHash=(Get-FileHash -LiteralPath $modelPath -Algorithm SHA256).Hash
        if ([string]$framing.imageIdentity -cnotmatch '^[a-f0-9]{64}$') { throw 'Identidade da imagem de enquadramento inválida.' }
        foreach ($name in @('desktopX','desktopY','desktopZoom','mobileX','mobileY','mobileZoom')) {
            $number=0
            if (-not [int]::TryParse([string]$framing.values.$name,[ref]$number)) { throw 'Valor de enquadramento inválido.' }
            $minimum=if ($name.EndsWith('Zoom')) {50} elseif ($name.EndsWith('X')) {-100} else {0}
            $maximum=if ($name.EndsWith('Zoom')) {300} else {100}
            if ($number -lt $minimum -or $number -gt $maximum) { throw 'Valor de enquadramento fora do limite.' }
        }
        $imagePath=Join-Path $source 'assets\produto-modal.png'
        if (-not (Test-Path -LiteralPath $imagePath -PathType Leaf)) { throw 'A imagem da página-base não foi encontrada.' }
        $imageHash=(Get-FileHash -LiteralPath $imagePath -Algorithm SHA256).Hash.ToLowerInvariant()
        $derivativeProof=$null
        if ($imageHash -cne [string]$framing.imageIdentity) {
            # Imagem diferente pode seguir para prévia; a revisão do enquadramento é manual.
            $derivativeProof=[PSCustomObject]@{ mode='review-required'; imageHash=$imageHash; framingRequiresReview=$true }
        }
        if ($null -ne $framing.imageIdentities) {
            if ([string]$framing.imageIdentities.desktop -cne [string]$framing.imageIdentity -or [string]$framing.imageIdentities.mobile -cnotmatch '^[a-f0-9]{64}$') { throw 'Identidades das imagens inválidas.' }
            $mobileImagePath=Join-Path $source 'assets\produto-modal-mobile.png'
            if (-not (Test-Path -LiteralPath $mobileImagePath -PathType Leaf)) { throw 'A imagem móvel da página-base não foi encontrada.' }
            if ((Get-FileHash -LiteralPath $mobileImagePath -Algorithm SHA256).Hash.ToLowerInvariant() -cne [string]$framing.imageIdentities.mobile) { throw 'A imagem móvel não corresponde ao enquadramento salvo.' }
            if ($imageHash -cne [string]$framing.imageIdentities.desktop) { throw 'A imagem desktop não corresponde ao enquadramento salvo.' }
        }
        if ([regex]::Matches($html,'<div\s+class=["'']visual["''][^>]*>\s*</div\s*>','IgnoreCase').Count -ne 1) { throw 'A página-base não usa o modelo de imagem compatível com o enquadramento.' }
    }
    if ([regex]::Matches($html,'</head\s*>','IgnoreCase').Count -ne 1) { throw 'A página-base precisa ter um único fechamento de head.' }
    if ($html -match '(?i)<script\b[^>]*\bsrc\s*=\s*["''][^"'']*track\.js(?:[?#][^"'']*)?["'']') { throw 'A página-base já contém uma tag de tracking.' }
    $targets = @($Payload.targets)
    if ($targets.Count -lt 1 -or $targets.Count -gt 50) { throw 'Selecione entre uma e 50 contas.' }
    $affiliate = [string]$Payload.affiliateUrl
    if (-not [string]::IsNullOrWhiteSpace($affiliate)) {
        $uri = $null
        if (-not [Uri]::TryCreate($affiliate, [UriKind]::Absolute, [ref]$uri) -or $uri.Scheme -ne 'https' -or $uri.UserInfo) { throw 'O link de afiliado deve ser HTTPS e não pode conter credenciais.' }
        $anchors = [Collections.Generic.List[string]]::new()
        $linkHtml = [regex]::Replace($html, '(?is)<!--.*?-->|<script\b[^>]*>.*?</script\s*>|<style\b[^>]*>.*?</style\s*>', '')
        foreach ($anchor in [regex]::Matches($linkHtml, '<a\b[^>]*>', 'IgnoreCase')) {
            $href = [regex]::Match($anchor.Value, '(?<![\w:-])href\s*=\s*(?<q>["\x27])(?<url>.*?)\k<q>', 'IgnoreCase')
            if ($href.Success -and [Net.WebUtility]::HtmlDecode($href.Groups['url'].Value) -ceq $affiliate) { $anchors.Add($anchor.Value) }
        }
        if ($anchors.Count -eq 0) { throw 'A página-base precisa ter um link HTML direto com o link de afiliado completo da entrega.' }
        foreach ($target in $targets) {
            $platform = [string]$target.platform
            if ($platform -notin @('gurumedia','clickbank')) { throw 'Selecione a plataforma da Track antes de analisar.' }
            $hostName = $uri.Host.ToLowerInvariant()
            $native = if ($platform -eq 'gurumedia') { $hostName -eq 'fasttrack20.com' -or $hostName.EndsWith('.fasttrack20.com') } else { $hostName.EndsWith('.hop.clickbank.net') -or ($hostName -eq 'hop.clickbank.net' -and $uri.Query -match '(?i)(?:^|[?&])affiliate=[^&]+' -and $uri.Query -match '(?i)(?:^|[?&])vendor=[^&]+') }
            $attribute = if ($platform -eq 'gurumedia') { 'data-track-gurumedia' } else { 'data-track-clickbank' }
            $marked = @($anchors | Where-Object { $_ -match ('(?i)(?<![\w:-])' + $attribute + '(?=\s|=|/?>)') }).Count -gt 0
            if (-not $native -and -not $marked) { throw 'O link de afiliado precisa ter o atributo de tracking da plataforma para que o clique seja capturado.' }
        }
    }
    $seenHosts = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
    $seenAccounts = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
    $plans = [Collections.Generic.List[object]]::new()
    for ($i=0; $i -lt $targets.Count; $i++) {
        $target = $targets[$i]
        $id = ([string]$target.accountId) -replace '\D',''
        $domain = ([string]$target.hpanelDomain).Trim().ToLowerInvariant()
        $hostName = ([string]$target.hostname).Trim().ToLowerInvariant()
        $key = [string]$target.productKey
        $hostPattern = '^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$'
        if ($id -notmatch '^\d{10}$' -or -not $seenAccounts.Add($id)) { throw 'Conta inválida ou duplicada.' }
        if ($domain -cnotmatch $hostPattern -or $hostName -cnotmatch $hostPattern -or -not $seenHosts.Add($hostName)) { throw 'Domínio inválido ou repetido.' }
        $suffix = ".$domain"
        if (-not $hostName.EndsWith($suffix, [StringComparison]::OrdinalIgnoreCase) -or $hostName.Substring(0,$hostName.Length-$suffix.Length).Contains('.')) { throw 'A URL deve ser um subdomínio direto do domínio da conta.' }
        if ($key -cnotmatch '^[a-z0-9](?:[a-z0-9._-]{0,251}[a-z0-9])?$' -or $key.Contains('..')) { throw 'Chave da Track inválida.' }
        $presellType = [string]$Payload.presellType
        if ($presellType -and $presellType -notin @('popup','robusta')) { throw 'Tipo de Pré-sell inválido.' }
        $variantSuffix = if ($presellType -eq 'robusta') { ' robusta' } else { '' }
        $destination = Join-Path $parent ('pag{0:D2} {1}{2}' -f ($i+1), $domain, $variantSuffix)
        if (Test-Path -LiteralPath $destination) { throw "A pasta de destino já existe e será preservada: $destination" }
        $plans.Add([PSCustomObject]@{ pageNumber=($i+1); accountId=$id; accountName=[string]$target.accountName; hpanelDomain=$domain; hostname=$hostName; productKey=$key; publicUrl="https://$hostName"; destination=$destination })
    }
    $state = [ordered]@{ source=$physicalSource; parent=$parent; files=$snapshot.ToArray(); targets=$plans.ToArray(); framing=$framing; framingModelHash=$framingModelHash; derivativeProof=$derivativeProof; claritySettings=$claritySettings; analyticsSettings=$analyticsSettings }
    $bytes = [Text.Encoding]::UTF8.GetBytes(($state | ConvertTo-Json -Depth 10 -Compress))
    $sha = [Security.Cryptography.SHA256]::Create()
    try { $fingerprint = [BitConverter]::ToString($sha.ComputeHash($bytes)).Replace('-','') } finally { $sha.Dispose() }
    return [PSCustomObject]@{ ready=$true; affiliateLinkChecked=(-not [string]::IsNullOrWhiteSpace($affiliate)); framingChecked=($null -ne $framing); framingModelHash=$framingModelHash; derivativeProof=$derivativeProof; claritySettings=$claritySettings; analyticsSettings=$analyticsSettings; fingerprint=$fingerprint; source=$source; parent=$parent; files=$snapshot.ToArray(); targets=$plans.ToArray() }
}

function Add-AgentFraming {
    param([string]$Html, [object]$Framing, [bool]$HasWebp, [string]$ModelCss)
    $v=$Framing.values
    $fmt={param($n) ([double]$n).ToString('0.###',[Globalization.CultureInfo]::InvariantCulture)}
    $dx=& $fmt ([int]$v.desktopX-50)
    $dy=& $fmt ([int]$v.desktopY-50)
    $mx=& $fmt ([int]$v.mobileX-50)
    $my=& $fmt ([int]$v.mobileY-50)
    $dz=& $fmt ([int]$v.desktopZoom/100.0)
    $mz=& $fmt ([int]$v.mobileZoom/100.0)
    $css='<style id="hub-framing">html{container-type:inline-size}.visual{position:relative;overflow:hidden;background-image:none!important;--hub-image:url("assets/produto-modal.png")}.hub-framing-image{background-image:var(--hub-image)}'
    if($HasWebp){$css+='@supports (background-image:image-set(url("assets/produto-modal.webp") type("image/webp"))){.visual{--hub-image:image-set(url("assets/produto-modal.webp") type("image/webp"),url("assets/produto-modal.png") type("image/png"))}}'}
    if($null -ne $Framing.imageIdentities){$css+='@media(max-width:640px){.visual{--hub-image:url("assets/produto-modal-mobile.png")}}'}
    $css+='@media(min-width:641px){.hub-framing-image{--hub-x:'+$dx+'%;--hub-y:'+$dy+'%;--hub-scale:'+$dz+'}}'
    $css+='@media(max-width:640px){.hub-framing-image{--hub-x:'+$mx+'%;--hub-y:'+$my+'%;--hub-scale:'+$mz+'}}'+$ModelCss+'</style>'
    $pattern='<div\s+class=["'']visual["''][^>]*>\s*</div\s*>'
    $Html=[regex]::Replace($Html,$pattern,{param($m) $m.Value -replace '</div\s*>','<div class="hub-framing-image" aria-hidden="true"></div></div>'},[Text.RegularExpressions.RegexOptions]::IgnoreCase)
    return $Html.Insert([regex]::Match($Html,'</head\s*>','IgnoreCase').Index,$css+"`n")
}

function New-AgentPages {
    param([object]$Payload, [string]$ProductsRoot, [string]$ScriptUrl, [string]$CollectorUrl)
    if ($Payload.confirmed -ne $true) { throw 'Confirme a preparação antes de criar as páginas.' }
    $plan = Get-AgentPagePlan -Payload $Payload -ProductsRoot $ProductsRoot
    if ([string]$Payload.fingerprint -cne $plan.fingerprint) { throw 'A página-base ou os destinos mudaram após a análise. Analise novamente.' }
    if ($ScriptUrl -cne 'https://track.travenzo.shop/track.js' -or $CollectorUrl -cne 'https://track.travenzo.shop/collect.php') { throw 'A configuração de tracking não corresponde à configuração esperada.' }
    $created = [Collections.Generic.List[object]]::new()
    foreach ($target in $plan.targets) {
        $stage = Join-Path $plan.parent ('.hub-agent-' + [Guid]::NewGuid().ToString('N'))
        try {
            [IO.Directory]::CreateDirectory($stage) | Out-Null
            foreach ($file in $plan.files) {
                $relative = $file.path.Replace('/',[IO.Path]::DirectorySeparatorChar)
                $from = Join-Path $plan.source $relative
                $to = Join-Path $stage $relative
                $folder = Split-Path -Parent $to
                [IO.Directory]::CreateDirectory($folder) | Out-Null
                [IO.File]::Copy($from, $to, $false)
                if ((Get-FileHash -LiteralPath $to -Algorithm SHA256).Hash -cne $file.hash) { throw 'Um arquivo da página-base mudou durante a cópia.' }
            }
            $index = Join-Path $stage 'index.html'
            $encoding = [Text.UTF8Encoding]::new($false, $true)
            $html = $encoding.GetString([IO.File]::ReadAllBytes($index))
            if ($null -ne $Payload.framing) {
                $modelPath=Join-Path $PSScriptRoot '..\src\copy-ficha\presell-framing-model.css'
                if ((Get-FileHash -LiteralPath $modelPath -Algorithm SHA256).Hash -cne $plan.framingModelHash) { throw 'O modelo de enquadramento mudou durante a preparação.' }
                $modelCss=$encoding.GetString([IO.File]::ReadAllBytes($modelPath))
                $html=Add-AgentFraming -Html $html -Framing $Payload.framing -HasWebp (($null -eq $plan.derivativeProof) -and (Test-Path -LiteralPath (Join-Path $stage 'assets\produto-modal.webp') -PathType Leaf)) -ModelCss $modelCss
            }
            $html = Set-PresellClarityTag -Html $html -Enabled $plan.claritySettings.enabled -ProjectId $plan.claritySettings.projectId
            $html = Set-PresellAnalyticsTag -Html $html -Enabled $plan.analyticsSettings.enabled -MeasurementId $plan.analyticsSettings.measurementId
            $tag = '<script src="' + $ScriptUrl + '" data-endpoint="' + $CollectorUrl + '" data-product-key="' + $target.productKey + '" data-presell-host="' + $target.hostname + '" async></script>'
            $position = [regex]::Match($html,'</head\s*>','IgnoreCase').Index
            [IO.File]::WriteAllText($index, $html.Insert($position, $tag + "`n"), $encoding)
            $pageFingerprint = Get-AgentPreparedFingerprint -Directory $stage -ProductsRoot $ProductsRoot
            [IO.Directory]::Move($stage, $target.destination)
            $created.Add([PSCustomObject]@{ ready=$true; pageNumber=$target.pageNumber; accountId=$target.accountId; accountName=$target.accountName; hpanelDomain=$target.hpanelDomain; publicUrl=$target.publicUrl; productKey=$target.productKey; sourceDirectory=$target.destination; fingerprint=$pageFingerprint })
        } catch {
            # A pasta temporária pertence exclusivamente a esta operação; nunca remova destinos finais.
            if ((Test-Path -LiteralPath $stage -PathType Container) -and (Test-PathWithinDirectory -Path $stage -Directory $plan.parent) -and (Split-Path -Leaf $stage) -match '^\.hub-agent-[0-9a-f]{32}$') { Remove-Item -LiteralPath $stage -Recurse -Force }
            return [PSCustomObject]@{ ready=$false; error=$_.Exception.Message; pages=$created.ToArray() }
        }
    }
    return [PSCustomObject]@{ ready=$true; pages=$created.ToArray() }
}
