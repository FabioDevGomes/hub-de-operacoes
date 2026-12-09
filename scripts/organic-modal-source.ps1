function Get-OrganicModalSourceInventory {
 param([string]$ProductsRoot,[string]$SourceDirectory)
 if(-not $ProductsRoot -or -not $SourceDirectory){throw 'Informe a pasta da página modal.'}
 $root=Get-CanonicalExistingPath $ProductsRoot
 $source=Get-CanonicalExistingPath $SourceDirectory
 if(-not (Test-PathWithinDirectory -Path $source -Directory $root)){throw 'A pasta da página precisa estar dentro da pasta de produtos.'}
 $top=Get-Item -LiteralPath $SourceDirectory -Force
 if(-not $top.PSIsContainer -or ($top.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Pasta de origem insegura.'}
 $pending=[Collections.Generic.Queue[object]]::new();$pending.Enqueue(@{directory=$source;prefix='';depth=0});$files=@();$seen=[Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase);$bytes=0
 while($pending.Count){
  $current=$pending.Dequeue()
  foreach($entry in @(Get-ChildItem -LiteralPath $current.directory -Force)){
   if($entry.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Links e atalhos não são permitidos na origem.'}
   $name=[string]$entry.Name
   if(!$name -or $name -in @('.','..') -or $name.StartsWith('.') -or $name.IndexOfAny([IO.Path]::GetInvalidFileNameChars()) -ge 0){throw 'Nome de arquivo inválido.'}
   $relative=if($current.prefix){$current.prefix+'/'+$name}else{$name}
   if(-not $seen.Add($relative)){throw 'Caminhos duplicados na origem.'}
   if($entry.PSIsContainer){if($current.depth -ge 4){throw 'Pastas profundas demais.'};$pending.Enqueue(@{directory=$entry.FullName;prefix=$relative;depth=$current.depth+1});continue}
   $physical=Get-CanonicalExistingPath $entry.FullName
   if(-not (Test-PathWithinDirectory -Path $physical -Directory $source)){throw 'Arquivo fora da origem.'}
   $bytes+=$entry.Length;if($bytes -gt 100MB -or $files.Count -ge 500){throw 'A base excede os limites locais.'}
   $files+=,@{name=$relative;bytes=[long]$entry.Length;sha256=(Get-FileHash -LiteralPath $physical -Algorithm SHA256).Hash}
  }
 }
 if(-not @($files|Where-Object {$_.name -ceq 'index.html'}).Count){throw 'index.html não encontrado na raiz da página.'}
 return @{status='verified';source=$source;files=@($files|Sort-Object name);bytes=$bytes}
}
