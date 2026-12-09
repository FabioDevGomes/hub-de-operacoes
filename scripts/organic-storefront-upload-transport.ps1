function Invoke-OrganicStorefrontUploadTransport {
 param([object]$File,[object]$Credentials,[scriptblock]$Request)
 $name=[string]$File.name;$bytes=$File.bytes
 if($name -cnotmatch '^(index\.html|image-[a-f0-9]{64}\.webp)$' -or $bytes -isnot [byte[]] -or $bytes.LongLength -gt 2MB){throw 'Arquivo da vitrine inválido.'}
 $base=$null
 if(-not [Uri]::TryCreate([string]$Credentials.url,[UriKind]::Absolute,[ref]$base) -or $base.Scheme -cne 'https' -or ($base.DnsSafeHost -notlike '*.hstgr.io' -and $base.DnsSafeHost -notlike '*.hostinger.com') -or $base.UserInfo -or $base.Query -or $base.Fragment){throw 'Endereço temporário inválido.'}
 if(-not [string]$Credentials.auth_key -or -not [string]$Credentials.rest_auth_key){throw 'Credenciais temporárias incompletas.'}
 $url=$base.AbsoluteUri.TrimEnd('/')+'/'+[Uri]::EscapeDataString($name)+'?override=false'
 & $Request 'POST' $url $Credentials $bytes $name
 & $Request 'PATCH' $url $Credentials $bytes $name
 return 'confirmed'
}
