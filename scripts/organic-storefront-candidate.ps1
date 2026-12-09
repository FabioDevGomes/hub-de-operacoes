function Convert-OrganicStorefrontPreviewToCandidate {
 param([string]$Html,[string]$Version,[string]$Domain)
 if($Version -cnotmatch '^[a-f0-9]{32}$' -or $Domain -cnotmatch '^(?=.{3,253}$)[a-z0-9](?:[a-z0-9.-]*[a-z0-9])$' -or $Domain.Contains('..')){throw 'Versão ou domínio inválido.'}
 $doc=[HtmlAgilityPack.HtmlDocument]::new();$doc.LoadHtml($Html)
 $head=@($doc.DocumentNode.SelectNodes('//head')|Where-Object {$_});$body=@($doc.DocumentNode.SelectNodes('//body')|Where-Object {$_});if($head.Count -ne 1 -or $body.Count -ne 1){throw 'Prévia inválida.'}
 $banners=@($doc.DocumentNode.SelectNodes('//p[contains(concat(" ", normalize-space(@class), " "), " banner ")]')|Where-Object {$_});if($banners.Count -ne 1 -or $banners[0].InnerText -cne 'Composition preview. This page has not been published. Product destinations are planned and may not be available.'){throw 'Aviso da prévia não reconhecido.'}
 $cards=@($doc.DocumentNode.SelectNodes('//article')|Where-Object {$_});if(!$cards.Count){throw 'Nenhum produto incluído.'}
 foreach($card in $cards){$links=@($card.SelectNodes('.//a')|Where-Object {$_});if($links.Count -ne 1){throw 'Produto sem destino planejado.'};$uri=$null;if(-not [Uri]::TryCreate($links[0].GetAttributeValue('href',''),[UriKind]::Absolute,[ref]$uri) -or $uri.Scheme -cne 'https' -or $uri.Host -cne $Domain -or $uri.UserInfo -or $uri.Query -or $uri.Fragment -or $uri.AbsolutePath -cnotmatch '^/produtos/[a-z0-9]+(?:-[a-z0-9]+)*/$'){throw 'Destino de produto inválido.'};$links[0].InnerHtml='View product';$links[0].Attributes.Remove('target')}
 $images=@($doc.DocumentNode.SelectNodes('//article//img')|Where-Object {$_});$files=[Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
 foreach($img in $images){$src=[Net.WebUtility]::HtmlDecode($img.GetAttributeValue('src',''));$prefix='/api/organic/storefront/preview?version='+$Version+'&file=';if(-not $src.StartsWith($prefix,[StringComparison]::Ordinal)){throw 'Imagem da prévia inválida.'};$name=$src.Substring($prefix.Length);if($name -cnotmatch '^image-[a-f0-9]{64}\.webp$'){throw 'Nome de imagem inválido.'};$img.SetAttributeValue('src',$name)|Out-Null;$null=$files.Add($name)}
 foreach($node in @($doc.DocumentNode.SelectNodes('//p[contains(concat(" ", normalize-space(@class), " "), " notice ")]')|Where-Object {$_})){$node.Remove()}
 $banners[0].Remove()
 foreach($node in @($head[0].SelectNodes('./meta[translate(@name,"ROBOTS","robots")="robots"]')|Where-Object {$_})){$node.Remove()}
 $canon=@($head[0].SelectNodes('./link[contains(translate(@rel,"CANONICAL","canonical"),"canonical")]')|Where-Object {$_});if($canon.Count){throw 'Canonical inesperado na prévia.'}
 $node=$doc.CreateElement('link');$node.SetAttributeValue('rel','canonical')|Out-Null;$node.SetAttributeValue('href',('https://'+$Domain+'/'))|Out-Null;$head[0].AppendChild($node)|Out-Null
 return @{html=$doc.DocumentNode.OuterHtml;images=@($files|Sort-Object)}
}
