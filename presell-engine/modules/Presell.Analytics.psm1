function Get-PresellAnalyticsTag {
    param([Parameter(Mandatory=$true)][string]$MeasurementId)
    if ($MeasurementId -cnotmatch '^G-[A-Z0-9]{4,32}$') { throw 'ID de métricas GA4 inválido.' }
    return @"
<script data-hub-ga4-id="$MeasurementId">
var hubGa4Test=new URLSearchParams(location.search).get('hub_test')==='1';
try{hubGa4Test=hubGa4Test||sessionStorage.getItem('tracking_mvp_hub_test_v1')==='1'}catch(e){}
if(location.protocol==='https:' && location.hostname!=='localhost' && location.hostname!=='127.0.0.1' && location.hostname!=='[::1]' && !hubGa4Test){
window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}
gtag('js',new Date());gtag('config','$MeasurementId',{page_location:location.origin+location.pathname});
var s=document.createElement('script');s.async=true;s.src='https://www.googletagmanager.com/gtag/js?id=$MeasurementId';document.head.appendChild(s);
}
</script>
"@.Trim()
}
function Get-PresellAnalyticsInspection {
    param([Parameter(Mandatory=$true)][string]$Html)
    $head=[regex]::Match($Html,'(?is)<head\b[^>]*>.*?</head\s*>')
    if(-not $head.Success -or [regex]::Matches($Html,'(?i)</head\s*>').Count -ne 1){throw 'A página precisa ter um único head válido.'}
    $managed=@();$suspicious=@()
    foreach($script in [regex]::Matches($Html,'(?is)<script\b[^>]*>.*?</script\s*>')){
        if($script.Value -notmatch '(?i)gtag|google-analytics|googletagmanager|data-hub-ga4-id'){continue}
        $marker=[regex]::Match($script.Value,'^<script data-hub-ga4-id="(G-[A-Z0-9]{4,32})">')
        if(-not $marker.Success){$suspicious+=$script.Value;continue}
        $id=$marker.Groups[1].Value
        if($script.Value -cne (Get-PresellAnalyticsTag $id) -or $script.Index -lt $head.Index -or ($script.Index+$script.Length) -gt ($head.Index+$head.Length)){$suspicious+=$script.Value;continue}
        $managed += [pscustomobject]@{id=$id;index=$script.Index;length=$script.Length}
    }
    if($suspicious.Count -or $managed.Count -gt 1){throw 'A página contém tag Analytics não reconhecida, duplicada ou fora do head.'}
    return [pscustomobject]@{existing=if($managed.Count){$managed[0]}else{$null}}
}
function Set-PresellAnalyticsTag {
    param([Parameter(Mandatory=$true)][string]$Html,[bool]$Enabled,[string]$MeasurementId='')
    if($Enabled -and $MeasurementId -cnotmatch '^G-[A-Z0-9]{4,32}$'){throw 'ID de métricas GA4 inválido.'}
    $inspection=Get-PresellAnalyticsInspection $Html
    if($inspection.existing){if(-not $Enabled){return $Html};if($inspection.existing.id -cne $MeasurementId){throw 'A página já contém tag GA4 de outro fluxo.'};return $Html}
    if(-not $Enabled){return $Html}
    $end=[regex]::Match($Html,'(?i)</head\s*>');return $Html.Insert($end.Index,(Get-PresellAnalyticsTag $MeasurementId)+"`n")
}
function Get-PresellAnalyticsSafeScanText {
    param([Parameter(Mandatory=$true)][string]$Html)
    $inspection=Get-PresellAnalyticsInspection $Html
    if($inspection.existing){return $Html.Remove($inspection.existing.index,$inspection.existing.length)}
    return $Html
}
Export-ModuleMember -Function Get-PresellAnalyticsTag,Get-PresellAnalyticsInspection,Set-PresellAnalyticsTag,Get-PresellAnalyticsSafeScanText
