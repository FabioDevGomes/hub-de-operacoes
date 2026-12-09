# FDP de curadoria GuruMedia

Na ficha da oferta, Request de curadoria cria uma tarefa no mecanismo `troca-hub-agentes`, vinculada a GuruMedia e ao Offer ID; não inicia agente nem altera a curadoria. A solicitação inclui dados conhecidos, avaliações e candidatas, a indicação de gráfico existente e SHA-256 do retrato de dados. A raiz é a pasta de produtos configurada no Hub. O caminho exibido ao criar a Request identifica `solicitacao.json`.

Para responder, leia a solicitação e grave uma nova tentativa sem sobrescrever dados anteriores em `tentativa-01/resposta.json` (numeração crescente). O agente precisa ter permissão de escrita para a pasta de troca; caso não tenha, deve solicitar acesso apropriado ou uma ponte autorizada. A Response segue o contrato global e acrescenta `dados.plataforma` e `dados.oferta_id` para a validação da curadoria. Não inclua credenciais. Exemplo estrutural (valores são ilustrativos):

```json
{
  "versao": 1,
  "id_tarefa": "tarefa-IDENTIFICADOR",
  "tentativa": 1,
  "situacao": "parcial",
  "respondida_em": "2026-11-29T15:00:00Z",
  "resumo": "Pesquisa realizada; gráfico aguarda coleta manual.",
  "arquivos": [],
  "pendencias": ["Coleta manual do gráfico"],
  "dados": {
    "plataforma": "GuruMedia",
    "oferta_id": "34200",
    "produto": {"nome": "Boltz Retro Device", "termo_pesquisa": "Boltz Retro Device"},
    "pagina": {"tipo": "TSL", "correspondencia_confirmada": true},
    "trends": {"resultado": "low_volume", "pesquisas": []},
    "imagens": {"avaliacoes": []},
    "palavras_chave": {"positivas": [], "negativas": []}
  }
}
```

O usuário clica em Response FTP; o Hub abre automaticamente a resposta mais recente disponível da tarefa atual, preservando as tentativas anteriores. O servidor confere o contrato global; a ficha confere também tipo, tarefa, tentativa, plataforma e ID da oferta, aplica os campos reconhecidos em uma transação no armazenamento ativo, registra o recebimento por oferta sem abrir prévia. A aplicação preserva campos preenchidos, avaliações e gráficos existentes, combina candidatas sem duplicar, informa conflitos e não confirma etapas pendentes automaticamente. Repetir a mesma tentativa é idempotente. Links de pesquisas do Google Trends não são incluídos nas novas Requests nem aplicados pelas Responses; registros anteriores são preservados. No armazenamento central, a revisão é conferida e os quatro registros são gravados em uma única transação; em conflito, nada é aplicado. Se o arquivo for alterado depois de recebido, a mesma tentativa é recusada. Uma nova Request preserva as tarefas anteriores em disco; a ficha referencia a Request mais recente. A prévia, registros locais de controle e horário não substituem os arquivos originais.

As candidatas negativas são editadas na aba Google Trends, abaixo das positivas. O FDP e as pesquisas de Google Imagens continuam usando a mesma lista global da oferta no registro de imagens; a mudança de aba não migra nem substitui dados.

Os motivos individuais opcionais usam `dados.palavras_chave.motivos`, uma lista de objetos `{ "tipo": "positiva" | "negativa", "termo": "...", "motivo": "..." }`. O termo deve corresponder à candidata. Motivos existentes são preservados em conflitos; os arrays de termos permanecem no formato original para a Entrega da campanha.

O campo de observações de Trends não é exibido nem preenchido pelo FDP. Observações anteriores permanecem preservadas. A Response registra pesquisas, período, resultados e Glimpse em `trends.fdpResearchDetails` e as justificativas individuais em `keywordCandidateReasons`; nem todos esses detalhes têm visualização dedicada nesta fase.
