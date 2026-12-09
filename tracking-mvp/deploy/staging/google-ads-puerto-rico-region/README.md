# Correção de Porto Rico na criação de campanhas

O serviço reconhece `PR` exclusivamente como o destino ativo `geoTargetConstants/2630`, classificado pelo Google como `Region`. Os demais códigos continuam sendo resolvidos como `Country`. Uma resposta ausente, duplicada ou diferente é recusada. A segmentação não é ampliada para os Estados Unidos.

## Arquivo para instalação manual

Destino: `/home/u572283517/domains/travenzo.shop/domains/travenzo.shop/private-tools/google-ads-campaign-action-service.php`

Enviar somente `hostinger-private-tools/google-ads-campaign-action-service.php`. Não há SQL, mudança de configuração, credenciais ou atualização do Hub local.

Em 02/12/2026, o arquivo então instalado foi baixado pelo gerenciador da Hostinger e comparado com a fonte local: o conteúdo era idêntico, ignorando apenas a quebra de linha final. Antes de substituir, confirme que a versão instalada não mudou desde essa conferência e preserve uma cópia do arquivo atual. Depois da instalação, a próxima validação representativa do lote permite verificar o comportamento real; não crie campanhas apenas para testar.

Testes locais simulam `PR`, outros países, mistura de destinos e respostas inválidas; não consultam a API Google Ads nem publicam campanhas.
