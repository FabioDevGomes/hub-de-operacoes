param([Parameter(Mandatory=$true)][string]$RequestPath,[string]$DesktopImage='', [string]$MobileImage='', [ValidateRange(1,999)][int]$ResponseNumber=1,[string]$Resumo='Imagem preparada para revisão do enquadramento.')
$ErrorActionPreference='Stop'
$item=Get-Item -LiteralPath $RequestPath -Force
if($item.PSIsContainer -or $item.Name -cne 'request.json' -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0 -or $item.Length -gt 200000){throw 'Request inválida.'}
$request=Get-Content -LiteralPath $item.FullName -Raw -Encoding UTF8|ConvertFrom-Json
if($request.protocolo -cne 'FDP' -or $request.versao -ne 1 -or $request.tipo -cne 'normalizar_imagem' -or $request.id_request -cnotmatch '^[a-f0-9]{32}$' -or $request.id_entrega -cnotmatch '^delivery-[A-Za-z0-9-]{1,100}$' -or $item.Directory.Name -cne ('request-'+$request.id_request)){throw 'Request de normalização inválida.'}
$devices=@($request.dados.devices);if($devices.Count -lt 1 -or $devices.Count -gt 2 -or @($devices | Where-Object { $_ -cnotin @('desktop','mobile') }).Count -or @($devices | Select-Object -Unique).Count -ne $devices.Count){throw 'Dispositivos inválidos.'}
$inputs=@{desktop=$DesktopImage;mobile=$MobileImage};$images=@();foreach($device in $devices){
 $source=Get-Item -LiteralPath ([string]$inputs[$device]) -Force
 if($source.PSIsContainer -or ($source.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0 -or $source.Length -lt 24 -or $source.Length -gt 5MB){throw 'Imagem inválida ou maior que 5 MB.'}
 $bytes=[IO.File]::ReadAllBytes($source.FullName);if([BitConverter]::ToString($bytes,0,8) -ne '89-50-4E-47-0D-0A-1A-0A'){throw 'Imagem precisa ser PNG.'}
 $images+=@{dispositivo=$device;arquivo=('imagem-'+$device+'.png');bytes=$bytes}
}
$folder=Join-Path $item.DirectoryName ('resposta-{0:D2}' -f $ResponseNumber)
if(Test-Path -LiteralPath $folder){throw 'A resposta já existe e será preservada.'}
[IO.Directory]::CreateDirectory($folder)|Out-Null
foreach($image in $images){$path=Join-Path $folder $image.arquivo;$stream=[IO.File]::Open($path,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None);try{$stream.Write($image.bytes,0,$image.bytes.Length)}finally{$stream.Dispose()}}
$output=[ordered]@{protocolo='FDP';versao=1;id_request=[string]$request.id_request;numero=$ResponseNumber;situacao='concluida';respondido_em=[DateTime]::UtcNow.ToString('o');resumo=$Resumo.Trim();imagens=@($images|ForEach-Object{@{dispositivo=$_.dispositivo;arquivo=$_.arquivo}});pendencias=@()}
$bytes=[Text.UTF8Encoding]::new($false).GetBytes(($output|ConvertTo-Json -Depth 10));$path=Join-Path $folder 'response.json';$stream=[IO.File]::Open($path,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None);try{$stream.Write($bytes,0,$bytes.Length)}finally{$stream.Dispose()}
Write-Output "Response de normalização preparada: $path"
