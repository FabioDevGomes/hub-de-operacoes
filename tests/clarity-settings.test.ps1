$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '..\scripts\clarity-settings.ps1')
$root=Join-Path ([IO.Path]::GetTempPath()) ('hub-clarity-test-'+[guid]::NewGuid().ToString('N'))
[IO.Directory]::CreateDirectory($root)|Out-Null
try {
  $initial=Read-ClaritySettings $root
  if($initial.enabled -or $initial.projectId -ne ''){throw 'Estado inicial incorreto.'}
  $saved=Save-ClaritySettings $root ([pscustomobject]@{enabled=$true;projectId='abc123'})
  if(-not $saved.enabled -or $saved.projectId -ne 'abc123'){throw 'Gravação não foi preservada.'}
  $disabled=Save-ClaritySettings $root ([pscustomobject]@{enabled=$false;projectId='abc123'})
  if($disabled.enabled -or $disabled.projectId -ne 'abc123'){throw 'Desativação não preservou o ID.'}
  foreach($id in @('https://clarity.microsoft.com','<script>bad</script>','')) {
    $rejected=$false;try{$null=Save-ClaritySettings $root ([pscustomobject]@{enabled=$true;projectId=$id})}catch{$rejected=$true}
    if(-not $rejected){throw 'ID inválido foi aceito.'}
  }
  if((Read-ClaritySettings $root).projectId -ne 'abc123'){throw 'Falha alterou os dados anteriores.'}
  Write-Output 'Configuração Clarity: verificações passaram.'
} finally { if ((Split-Path -Leaf $root) -match '^hub-clarity-test-[a-f0-9]{32}$') { Remove-Item -LiteralPath $root -Recurse -Force } }
