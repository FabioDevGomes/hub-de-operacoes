# Identificação de acessos de teste — pacote local

Não publicado. Confira a versão atual dos arquivos em produção antes de substituir; somente o track.js público foi comparado em 01/12/2026, antes desta alteração. Coletor e schema em produção não foram verificados. Não sobrescreva outras alterações de produção sem conciliá-las.

1. No phpMyAdmin selecione o banco de tracking reconhecido pela tabela tracking_events. O nome exato não foi verificado. Confira se a coluna is_test existe; se não existir execute database/tracking-event-test-marker.sql uma única vez. Se existir, pare e compare tipo e significado.
2. Atualize collect.php no diretório /home/u572283517/domains/travenzo.shop/public_html/track/.
3. Atualize track.js e test.html no mesmo diretório; limpe a CDN se necessário e confira a versão servida. A CDN anteriormente apresentou max-age de 604800 segundos.
4. Atualize e reinicie o Hub local. Gere uma visita e clique manuais de teste somente após o deploy e confirme no banco is_test=1 nos dois eventos, sem postback de venda sintético. Confira também uma visita sem marcador como 0, separando-a do tráfego de campanhas.

O contrato está em tracking-mvp/CONTRATO-ACESSOS-TESTE.md. A taxa de avanço, vendas, postbacks e integrações externas não são modificados neste pacote.
