# Ajuste por dispositivo

Pacote incremental para leitura e ajuste do modificador por dispositivo em campanhas Search com CPA desejado direto. Os arquivos estão preparados localmente; não foram publicados nem validados com uma campanha real.

Destino no servidor: `/home/u572283517/domains/travenzo.shop/domains/travenzo.shop/private-tools`

Copie, nesta ordem, os arquivos da pasta `hostinger-private-tools`:

1. `google-ads-device-bid-service.php` — novo serviço de leitura, comparação e confirmação.
2. `google-ads-campaign-action-service.php` — serviço existente atualizado para encaminhar as operações. Preserve uma cópia do arquivo atual antes da substituição e confira alterações paralelas no servidor.

Não há SQL ou alterações de credenciais. O serviço depende dos arquivos privados já instalados e da autorização existente para escrita de campanhas.

No Hub atualizado, abra Configuração em Dispositivos e clique em Consultar ajuste atual. A consulta consome cota do Google Ads. Confira campanha, dispositivo, ajuste e prévia; confirme somente se desejar alterar a campanha. O servidor consulta novamente antes de gravar e após gravar. Uma falha após o envio exige conferir o Google Ads antes de repetir.

O serviço exige um critério de dispositivo identificado e recusa ajustes por grupo de anúncios ou estratégias incompatíveis. Não foram testados dados reais, permissões ou compatibilidade da conta remota; o Google Ads pode rejeitar a operação.
