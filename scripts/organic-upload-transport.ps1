# Adaptador isolado: só deve ser chamado por operação já validada e autorizada.
# Não fornece endpoint, não decide destino e não demonstra garantias da Hostinger.
function Invoke-OrganicUploadTransport {
 param([object]$File,[string]$Directory,[object]$Credentials,[scriptblock]$Request)
 $name=[string]$File.name;$bytes=$File.bytes
 if($Directory -cnotmatch '^produtos/[a-z0-9]+(?:-[a-z0-9]+)*$' -or -not $name -or $name -in @('.','..') -or $name -match '[/\\\x00-\x1f]' -or $bytes -isnot [byte[]] -or $bytes.LongLength -gt 100MB){throw 'Dados de envio inválidos.'}
 $base=$null;if(-not [Uri]::TryCreate([string]$Credentials.url,[UriKind]::Absolute,[ref]$base) -or $base.Scheme -cne 'https' -or ($base.DnsSafeHost -notlike '*.hstgr.io' -and $base.DnsSafeHost -notlike '*.hostinger.com') -or $base.UserInfo -or $base.Query -or $base.Fragment){throw 'Endereço temporário inválido.'}
 if(-not [string]$Credentials.auth_key -or -not [string]$Credentials.rest_auth_key){throw 'Credenciais temporárias incompletas.'}
 $target=$Directory+'/'+$name;$encoded=(@($target -split '/'|ForEach-Object {[Uri]::EscapeDataString($_)}) -join '/');$url=$base.AbsoluteUri.TrimEnd('/')+'/'+$encoded+'?override=false'
 & $Request 'POST' $url $Credentials $bytes $target
 & $Request 'PATCH' $url $Credentials $bytes $target
 return 'confirmed'
}
