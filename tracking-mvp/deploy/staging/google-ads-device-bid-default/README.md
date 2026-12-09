# Ajuste por dispositivo sem multiplicador definido

Destino: `/home/u572283517/domains/travenzo.shop/domains/travenzo.shop/private-tools`.

Substituir somente `google-ads-device-bid-service.php` pela versão deste pacote; o serviço de ações anterior permanece necessário. Não há SQL ou mudança de credenciais.

Quando a API retorna o critério de dispositivo identificado sem o campo opcional `bidModifier`, a leitura usa o padrão neutro 1 (0%). Um zero explícito continua significando exclusão do dispositivo (−100%). Valor inválido, critério ausente, duplicado ou divergente continuam bloqueados. A leitura de ajustes de grupo e as verificações antes e depois da gravação permanecem.

Testado com respostas simuladas; não houve teste com campanha real. Após o envio, consulte o ajuste atual e compare-o com o Google Ads antes de confirmar qualquer alteração.
