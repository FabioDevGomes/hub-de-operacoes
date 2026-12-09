# Taxa de avanço sem testes — atualização local

Não publicada. Depende primeiro da migração e da implantação do pacote `../presell-test-events/`: sem a coluna `tracking_events.is_test`, o serviço não conseguirá calcular a taxa. Confirme o banco e siga a ordem descrita nesse pacote.

### **Pasta privada**

`/home/u572283517/domains/travenzo.shop/domains/travenzo.shop/private-tools/`

Após comparar e conciliar o serviço existente no servidor, copie `tracking-clicks-report-service.php` desta pasta local:

```text
C:\Users\Fabio-Vaio\Documents\Codex\2026-08-23\contexto-permanente-trabalho-com-marketing-de\painel-operacao\tracking-mvp\deploy\staging\advance-test-filter\hostinger-private-tools
```

O serviço em produção não foi comparado; não substitua alterações que existam apenas no servidor. O wrapper público não muda. Atualize o Hub local após o serviço; sem a resposta com os novos contadores, a interface mostrará a taxa indisponível.

Sessões com algum evento `is_test=1` são excluídas; sessões sem teste com algum evento `is_test=NULL` são contadas como origem desconhecida e também excluídas. Apenas sessões com todos os eventos classificados como 0 entram na taxa. O campo 0 não comprova que a visita veio de anúncio. Esses critérios afetam somente o cálculo de avanço; os eventos existentes não são alterados. O período permanece o do relatório anterior.

Consulta validada em MySQL 8.4 isolado com eventos sintéticos: sessões elegíveis, testes, origem desconhecida, cliques repetidos e filtros de campanha, plataforma e data. O teste executou a consulta SQL real com parâmetros substituídos por valores de teste; não validou a conexão PHP/MySQL nem a versão em produção. Confira o serviço e o banco de produção antes de publicar, sem gerar venda sintética.
