# O usuário autorizou a proteção prática da Pré-sell: a verificação não é atômica contra outros sistemas.

function Invoke-OrganicUploadGuarded {
 param([string]$ProductsRoot,[object]$Payload,[scriptblock]$ExecutePrepared)
 if($Payload.confirmed -ne $true){return @{status='blocked';message='Confirme a operação antes de enviar.'}}
 $id=[string]$Payload.deliveryId;$expected=[string]$Payload.version
 if($id -cnotmatch '^delivery-[A-Za-z0-9-]{1,100}$' -or $expected -cnotmatch '^[a-f0-9]{32}$'){throw 'Identidade inválida.'}
 $plan=Get-OrganicUploadPlan $ProductsRoot $Payload
 if($plan.status -ne 'prepared' -or $plan.version -cne $expected){return @{status='blocked';message='A versão ou o destino mudou. Confira novamente.'}}
 return & $ExecutePrepared $ProductsRoot $Payload $plan
}
