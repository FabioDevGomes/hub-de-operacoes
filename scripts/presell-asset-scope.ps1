function Get-PresellAssetScope {
    param([string]$DeliveryId, [string]$PresellType)
    if ($DeliveryId -notmatch '^delivery-[A-Za-z0-9-]{1,100}$') { throw [ArgumentException]::new('Entrega inválida.') }
    if ($PresellType -and $PresellType -notin @('popup','robusta')) { throw [ArgumentException]::new('Tipo de Pré-sell inválido.') }
    if ($PresellType -eq 'robusta') { return $DeliveryId + '-robusta' }
    return $DeliveryId
}
