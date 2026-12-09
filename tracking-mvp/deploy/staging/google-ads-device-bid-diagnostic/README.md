# Diagnóstico da leitura de ajuste por dispositivo

Este pacote substitui apenas `google-ads-device-bid-service.php` em `/home/u572283517/domains/travenzo.shop/domains/travenzo.shop/private-tools`. Pressupõe que o serviço de ações do pacote anterior já está instalado. Não há SQL ou mudança de credenciais.

O serviço passa a distinguir ausência de critério, multiplicador ausente, critério duplicado e identificador divergente. Não assume que ausência signifique 0% e não altera campanhas durante a consulta. O Hub local deve ser atualizado para apresentar as mensagens novas.

Após enviar o arquivo e atualizar a tela, consulte novamente o mesmo dispositivo e informe a mensagem exibida. A consulta consome cota. O pacote não garante que a consulta será bem-sucedida; ele identifica qual validação rejeitou a leitura.
