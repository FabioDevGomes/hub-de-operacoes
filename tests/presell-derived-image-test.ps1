$ErrorActionPreference='Stop'
$repo=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
. (Join-Path $repo 'scripts\presell-agent-files.ps1')
$testRoot=Join-Path ([IO.Path]::GetTempPath()) ('hub-derivative-flow-'+[guid]::NewGuid().ToString('N'))
function Resolve-SafeDestination([string]$Value){return [IO.Path]::GetFullPath($Value)}
function Get-CanonicalExistingPath([string]$Path){return [IO.Path]::GetFullPath($Path)}
function Test-PathWithinDirectory([string]$Path,[string]$Directory){$p=[IO.Path]::GetFullPath($Path).TrimEnd('\');$d=[IO.Path]::GetFullPath($Directory).TrimEnd('\');return $p -ieq $d -or $p.StartsWith($d+'\',[StringComparison]::OrdinalIgnoreCase)}
try {
 Add-Type -AssemblyName System.Drawing
 $source=Join-Path $testRoot 'product\base';$originals=Join-Path $testRoot 'imagens-modal-presell'
 [IO.Directory]::CreateDirectory((Join-Path $source 'assets'))|Out-Null;[IO.Directory]::CreateDirectory($originals)|Out-Null
 $original=Join-Path $originals ('delivery-test-'+('a'*32)+'.png');$derived=Join-Path $source 'assets\produto-modal.png'
 $bitmap=[Drawing.Bitmap]::new(2,2)
 try {for($y=0;$y -lt 2;$y++){for($x=0;$x -lt 2;$x++){$bitmap.SetPixel($x,$y,[Drawing.Color]::Red)}};$bitmap.Save($original,[Drawing.Imaging.ImageFormat]::Png);$bitmap.SetPixel(0,0,[Drawing.Color]::Blue);$bitmap.Save($derived,[Drawing.Imaging.ImageFormat]::Png)} finally {$bitmap.Dispose()}
 [IO.File]::WriteAllText((Join-Path $source 'index.html'),'<html><head></head><body><div class="visual"></div><a href="https://www.fasttrack20.com/test">Oferta</a></body></html>')
 [IO.File]::WriteAllText((Join-Path $source 'assets\produto-modal.webp'),'stale webp')
 $oh=(Get-FileHash $original -Algorithm SHA256).Hash.ToLowerInvariant();$dh=(Get-FileHash $derived -Algorithm SHA256).Hash.ToLowerInvariant()
 $proof=@{deliveryId='delivery-test';originalSha256=$oh;derivedSha256=$dh;editAreas=@(@{x=0;y=0;width=1;height=1});protectedAreas=@(@{x=1;y=0;width=1;height=2})}
 $proof | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath ($source+'.framing-proof.json') -Encoding UTF8
 $payload=[PSCustomObject]@{deliveryId='delivery-test';sourceDirectory=$source;affiliateUrl='https://www.fasttrack20.com/test';framing=[PSCustomObject]@{imageIdentity=$oh;values=[PSCustomObject]@{desktopX=53;desktopY=33;desktopZoom=125;mobileX=42;mobileY=70;mobileZoom=150}};targets=@([PSCustomObject]@{accountId='1234567890';accountName='test';hpanelDomain='example.com';hostname='produto.example.com';productKey='teste';platform='gurumedia'})}
 $plan=Get-AgentPagePlan $payload $testRoot
 if(-not $plan.framingChecked -or -not $plan.derivativeProof.framingRequiresReview -or $plan.derivativeProof.imageHash -ne $dh){throw 'Derivada não foi marcada para revisão.'}
 $payload | Add-Member fingerprint $plan.fingerprint; $payload | Add-Member confirmed $true
 $result=New-AgentPages $payload $testRoot 'https://track.travenzo.shop/track.js' 'https://track.travenzo.shop/collect.php'
 if(-not $result.ready){throw $result.error}
 $html=[IO.File]::ReadAllText((Join-Path $result.pages[0].sourceDirectory 'index.html'))
 if($html -notmatch '--hub-x:3%;--hub-y:-17%;--hub-scale:1\.25' -or $html -match 'image-set\(url\("assets/produto-modal.webp"\)'){throw 'Enquadramento ou escolha da imagem inválidos.'}
 $base2=Join-Path $testRoot 'product2\base';[IO.Directory]::CreateDirectory((Join-Path $base2 'assets'))|Out-Null
 [IO.File]::Copy($derived,(Join-Path $base2 'assets\produto-modal.png'));[IO.File]::Copy($original,(Join-Path $base2 'assets\produto-modal-mobile.png'))
 [IO.File]::Copy((Join-Path $source 'index.html'),(Join-Path $base2 'index.html'))
 $pair=[PSCustomObject]@{deliveryId='delivery-test';sourceDirectory=$base2;affiliateUrl='https://www.fasttrack20.com/test';framing=[PSCustomObject]@{imageIdentity=$dh;imageIdentities=[PSCustomObject]@{desktop=$dh;mobile=$oh};values=$payload.framing.values};targets=$payload.targets}
 $pairPlan=Get-AgentPagePlan $pair $testRoot;$pair|Add-Member fingerprint $pairPlan.fingerprint;$pair|Add-Member confirmed $true
 $pairResult=New-AgentPages $pair $testRoot 'https://track.travenzo.shop/track.js' 'https://track.travenzo.shop/collect.php';if(-not $pairResult.ready){throw $pairResult.error}
 $pairHtml=[IO.File]::ReadAllText((Join-Path $pairResult.pages[0].sourceDirectory 'index.html'))
 if(-not $pairHtml.Contains('@media(max-width:640px){.visual{--hub-image:url("assets/produto-modal-mobile.png")}}')){throw 'Imagem móvel não foi aplicada na página preparada.'}
 if((Get-FileHash (Join-Path $pairResult.pages[0].sourceDirectory 'assets\produto-modal.png') -Algorithm SHA256).Hash.ToLowerInvariant() -ne $dh -or (Get-FileHash (Join-Path $pairResult.pages[0].sourceDirectory 'assets\produto-modal-mobile.png') -Algorithm SHA256).Hash.ToLowerInvariant() -ne $oh){throw 'Imagens não foram preservadas.'}
 Write-Output 'PASS: imagem derivada segue para revisão e WebP anterior não é usado.'
} finally { if((Split-Path -Leaf $testRoot) -match '^hub-derivative-flow-[0-9a-f]{32}$' -and (Test-Path -LiteralPath $testRoot)){Remove-Item -LiteralPath $testRoot -Recurse -Force} }
