# Comunicação local entre Hub e agentes — contrato proposto v1

O Hub cria uma solicitação por tarefa; o agente lê os dados e instruções, executa somente o trabalho autorizado e grava uma resposta. O usuário solicita o envio e o recebimento no Hub e faz as revisões. A aprovação, publicação e criação ou alteração de campanha são etapas separadas.

## Arquivos

Cada tarefa usa uma pasta própria em `troca-hub-agentes/<id_tarefa>/`: `solicitacao.json`, e `tentativa-01/resposta.json` com seus arquivos em `tentativa-01/arquivos/`. Novas tentativas preservam as anteriores. Caminhos em respostas são relativos à pasta da tarefa. Não inclua credenciais ou dados de outras entregas.

Prefira referenciar assets e resultados já existentes em vez de copiá-los quando o fluxo permitir e isso simplificar a execução. A referência deve apontar para uma localização permitida pelo fluxo, com vínculo à entrega e verificação pertinente; os arquivos precisam permanecer disponíveis e íntegros enquanto forem necessários. Se o contrato de um fluxo exigir que resultados fiquem na pasta da tarefa, mantenha essa regra até que seja alterada expressamente. Na pré-sell, as páginas preparadas por conta ficam em pastas próprias e o Response FDP registra seus caminhos e assinaturas; receber a resposta não copia novamente esses arquivos. A preparação ainda pode criar cópias por conta quando o fluxo exigir.

## Solicitação

Campos obrigatórios: `versao` (1), `id_tarefa`, `tipo`, `criada_em` (data ISO 8601), `instrucoes` e `dados` (objeto específico do fluxo). `id_entrega` é opcional quando o fluxo não usa entregas. O Hub gera os identificadores, e define escopo autorizado e resultado esperado.

## Resposta

Campos obrigatórios: `versao` (1), `id_tarefa`, `tentativa` (inteiro a partir de 1), `situacao` (`concluida`, `parcial` ou `bloqueada`), `respondida_em`, `resumo`, `arquivos` e `pendencias`. Cada arquivo possui `tipo` e `caminho`. A resposta deve ser gravada após os arquivos estarem disponíveis. Concluída não significa aprovada nem publicada.

## Recebimento e estado

O Hub deve verificar identidade, versão, tentativa, existência dos arquivos e sua localização física na pasta permitida, inclusive links simbólicos. Os fluxos adicionam verificações específicas. O recebimento deve ser idempotente e preservar o histórico. Estados sugeridos: preparada, enviada, resposta disponível, recebida e precisa de atenção; enviada não comprova que o agente esteja trabalhando.

Uma correção gera nova tentativa associada à tarefa. Mudança nos dados essenciais exige nova solicitação ou versão explicitamente identificada. Não introduzir monitoramento automático antes de existir necessidade.

## Instruções comuns ao agente

Leia a solicitação e as instruções aplicáveis ao fluxo. Use os dados e arquivos indicados, respeite o escopo autorizado e preserve resultados existentes. Execute o trabalho possível, registre limitações e pendências e grave a resposta no formato da tentativa. Não declare revisão, publicação ou coleta concluída sem evidência. Deixe o resultado disponível para recebimento e revisão no Hub.

## Compatibilidade

A pré-sell implementa Request e Response FDP próprios em `fdp/presell` e mantém o contexto legado vinculado. O Hub também cria uma tarefa global separada; seus campos e pastas não são intercambiáveis com o FDP de pré-sell. Consulte `docs/presell-exchange.md`. Preserve entregas anteriores, verificações de contas, links, assinaturas e tracking. O usuário faz a revisão visual.
