# Leitura de ajustes herdados por dispositivo

Substituir somente `google-ads-device-bid-service.php` em `/home/u572283517/domains/travenzo.shop/domains/travenzo.shop/private-tools`. O serviço de ações já publicado é necessário. Não há SQL ou alteração de credenciais.

A leitura consulta os modificadores do dispositivo selecionado e permite origem `CAMPAIGN`, que representa herança da campanha. Origem `AD_GROUP`, desconhecida, resposta inconsistente ou leitura com mais de 10.000 registros mantêm o bloqueio. O valor ausente de campanha continua sendo tratado como padrão neutro; zero explícito continua sendo exclusão do dispositivo.

O ajuste não foi testado com conta real. Após publicar, consulte novamente e compare a prévia com o Google Ads antes de confirmar. A consulta e as verificações da gravação consomem cota da API.
