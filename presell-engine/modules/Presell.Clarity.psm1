function Get-PresellClarityTag {
    param([Parameter(Mandatory=$true)][string]$ProjectId)
    if ($ProjectId -cnotmatch '^[A-Za-z0-9]{1,64}$') { throw 'ID do projeto Clarity inválido.' }
    return @"
<script data-hub-clarity-id="$ProjectId">
if(location.protocol==='https:' && location.hostname!=='localhost' && location.hostname!=='127.0.0.1' && location.hostname!=='[::1]'){
(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y)})(window,document,"clarity","script","$ProjectId");
}
</script>
"@.Trim()
}
function Get-PresellClarityInspection {
    param([Parameter(Mandatory=$true)][string]$Html)
    $head=[regex]::Match($Html,'(?is)<head\b[^>]*>.*?</head\s*>')
    if (-not $head.Success -or [regex]::Matches($Html,'(?i)</head\s*>').Count -ne 1) { throw 'A página precisa ter um único head válido.' }
    $scripts=[regex]::Matches($Html,'(?is)<script\b[^>]*>.*?</script\s*>')
    $managed=@();$suspicious=@()
    foreach($script in $scripts) {
        if($script.Value -notmatch '(?i)clarity') { continue }
        $marker=[regex]::Match($script.Value,'(?i)^<script data-hub-clarity-id="([A-Za-z0-9]{1,64})">')
        if(-not $marker.Success) { $suspicious += $script.Value; continue }
        $id=$marker.Groups[1].Value
        if($script.Value -cne (Get-PresellClarityTag $id) -or $script.Index -lt $head.Index -or ($script.Index+$script.Length) -gt ($head.Index+$head.Length)) { $suspicious += $script.Value; continue }
        $managed += [pscustomobject]@{ id=$id; index=$script.Index; length=$script.Length }
    }
    if($suspicious.Count -or $managed.Count -gt 1) { throw 'A página contém uma tag Clarity não reconhecida, duplicada ou fora do head. Revise antes de continuar.' }
    return [pscustomobject]@{ existing=if($managed.Count){$managed[0]}else{$null} }
}
function Set-PresellClarityTag {
    param([Parameter(Mandatory=$true)][string]$Html,[bool]$Enabled,[string]$ProjectId='')
    if($Enabled -and $ProjectId -cnotmatch '^[A-Za-z0-9]{1,64}$') { throw 'ID do projeto Clarity inválido.' }
    $inspection=Get-PresellClarityInspection $Html
    if($inspection.existing) {
        if(-not $Enabled) { return $Html.Remove($inspection.existing.index,$inspection.existing.length) }
        if($inspection.existing.id -cne $ProjectId) { throw 'A página já contém uma tag Clarity de outro projeto. Revise antes de continuar.' }
        return $Html
    }
    if(-not $Enabled) { return $Html }
    $end=[regex]::Match($Html,'(?i)</head\s*>')
    return $Html.Insert($end.Index,(Get-PresellClarityTag $ProjectId)+"`n")
}
function Get-PresellClaritySafeScanText {
    param([Parameter(Mandatory=$true)][string]$Html)
    $inspection=Get-PresellClarityInspection $Html
    if($inspection.existing) { return $Html.Remove($inspection.existing.index,$inspection.existing.length) }
    return $Html
}
Export-ModuleMember -Function Get-PresellClarityTag,Get-PresellClarityInspection,Set-PresellClarityTag,Get-PresellClaritySafeScanText
