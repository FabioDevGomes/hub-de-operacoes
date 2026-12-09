# Ajustes de dispositivos sem configuração no grupo

Destino: `/home/u572283517/domains/travenzo.shop/domains/travenzo.shop/private-tools`. Substituir somente `google-ads-device-bid-service.php`. Não há SQL nem mudanças de credenciais.

Para o dispositivo selecionado, o serviço distingue registros herdados e registros com origem não especificada e sem multiplicador. Estes são tratados como sem ajuste próprio. Ajustes explicitamente atribuídos ao grupo, multiplicador presente com origem não especificada, origem desconhecida ou dados inconsistentes mantêm o bloqueio. Zero explícito nunca é tratado como ausência. As verificações anteriores de campanha e de escrita continuam.

O Google Ads mostrou “Nenhum” para ajustes de grupo em smartphone e computador da campanha Power Blast Plus 15. A resposta exata da API não foi inspecionada; por isso, não há garantia de que esta alteração elimine o bloqueio nessa campanha. Testes de serviço simulados passaram; nenhuma campanha foi alterada. Depois de publicar, consulte novamente e compare a prévia com o Google Ads antes de confirmar.
