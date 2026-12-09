$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '..\scripts\restart-products-root.ps1')
$dir=Join-Path ([IO.Path]::GetTempPath()) ('hub-restart-test-'+[Guid]::NewGuid().ToString('N'))
[IO.Directory]::CreateDirectory($dir) | Out-Null
$file=Join-Path $dir 'products-root.txt'
try {
 if ((Resolve-RestartProductsRoot $file 'C:\antiga') -ne 'C:\antiga') { throw 'Fallback incorreto' }
 [IO.File]::WriteAllText($file,'C:\nova')
 if ((Resolve-RestartProductsRoot $file 'C:\antiga') -ne 'C:\nova') { throw 'Configuração não prevaleceu' }
 [IO.File]::WriteAllText($file,' ')
 $failed=$false;try { Resolve-RestartProductsRoot $file 'C:\antiga' | Out-Null } catch { $failed=$true }; if(-not $failed){throw 'Configuração vazia aceita'}
 'PASS: raiz configurada prevalece, fallback preservado, valor vazio recusado'
} finally { if ((Split-Path -Leaf $dir) -match '^hub-restart-test-[0-9a-f]{32}$' -and (Test-Path -LiteralPath $file)) { Remove-Item -LiteralPath $file; Remove-Item -LiteralPath $dir } }
