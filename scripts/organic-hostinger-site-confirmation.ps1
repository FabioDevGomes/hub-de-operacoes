function Confirm-OrganicHostingerSite {
    param([string]$ProductsRoot)
    $before = Get-OrganicStorefrontConfig $ProductsRoot
    if ($before.status -ne 'present') { return @{ status='missing'; message='Escolha e salve um domínio antes de conferir.' } }
    $domain = [string]$before.config.domain
    $account = [string]$before.config.account
    $revision = [string]$before.config.revision
    $result = Get-HostingerWebsites -Token (Get-HostingerToken)
    $matches = @($result.sites | Where-Object { [string]$_.domain -ieq $domain -and [string]$_.username -ceq $account -and [string]$_.websiteType -ne 'subdomain' })
    $after = Get-OrganicStorefrontConfig $ProductsRoot
    if ($after.status -ne 'present' -or [string]$after.config.revision -cne $revision) { return @{ status='changed'; message='O domínio planejado mudou durante a consulta. Confira novamente.' } }
    if ($matches.Count -ne 1) { return @{ status='unconfirmed'; domain=$domain; account=$account; message='Não foi possível identificar um único site para este domínio e conta.' } }
    $site = $matches[0]
    $root = [string]$site.rootDirectory
    if (-not $root -or $root.Length -gt 500 -or $root -match '[\x00-\x1f\x7f]') { return @{ status='unconfirmed'; domain=$domain; account=$account; message='A Hostinger não informou uma raiz de site válida.' } }
    $state = ([string]$site.status).Trim().ToLowerInvariant()
    if ($state -notin @('habilitado','enabled','active')) { return @{ status='unconfirmed'; domain=$domain; account=$account; message='A situação atual do site não foi confirmada como habilitada.' } }
    return @{ status='confirmed'; domain=$domain; account=$account; rootDirectory=$root; checkedAtUtc=[string]$result.checkedAtUtc; revision=$revision }
}
