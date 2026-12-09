# Protocolo FDP da pré-sell

O Request FDP cria `fdp/presell/<entrega>/request-<id>/request.json` sob a raiz de produtos e um contexto vinculado em `troca-presell/<entrega>/contexto-<id>.json`. O usuário aciona Request e Response no Hub; o agente lê e escreve arquivos. Os horários nos botões registram operações concluídas por entrega.

O Request inclui identidade da entrega, oferta, plataforma, contas e destinos, assets, enquadramentos salvos e instruções. A Response fica em `resposta-<NN>/response.json`, identificada pelo mesmo Request e número crescente. O Hub lê a última resposta, verifica o vínculo e registra a revisão; não sobrescreva solicitações, resultados ou arquivos existentes. Uma resposta parcial ou bloqueada comunica pendências, sem declarar revisão ou publicação. Se dados essenciais mudarem, gere novo Request.

Para preparar as páginas, crie uma pasta-base nova sob a raiz de produtos e execute `powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/presell-exchange-prepare.ps1 -ContextPath <contexto> -SourceDirectory <base> -ResponseNumber <numero> -Resumo <alterações>`. O servidor analisa e cria páginas por conta e suas assinaturas; o Response FDP referencia essas pastas e não as copia novamente. O recebimento confere o vínculo com a entrega, contas, URLs e assinaturas; Tracks ausentes podem exigir confirmação no Hub. Não publica. Contextos e resultados anteriores continuam legíveis.

O Request também cria uma tarefa global em `troca-hub-agentes`, com seu próprio contrato. Consulte `docs/comunicacao-hub-agentes.md` quando esse fluxo for aplicável. Não confunda as pastas ou presuma implementação FDP em outras telas.

## Microsoft Clarity na Request

Novas Requests registram em dados.clarity o estado enabled e o projectId da configuração global no momento do envio. O contexto correspondente contém os mesmos valores. O Hub adiciona a tag automaticamente durante a preparação por conta; o agente não deve adicionar outra. Se a configuração mudar antes da preparação, o Hub solicita uma nova Request para evitar divergência. Requests antigas sem o campo continuam aceitas. A configuração não altera páginas já publicadas.

## Padrão visual aprovado

Adapte a identidade e a copy aos dados confirmados da oferta. Preserve os arquivos originais, links, parâmetros e tracking. Use os enquadramentos salvos como referência.

A área do produto do modal usa uma única imagem final contínua, com a extensão incorporada à própria cena. Não use outra imagem atrás para preencher bordas nem repita produto ou cenário; evite faixas e emendas. A captura da oferta atrás do modal é separada. Prefira a mesma imagem para computador e celular com enquadramentos independentes; use variantes quando necessário.

Com FAQ fechado, a imagem preenche a área. Com FAQ aberto no computador, mantenha o produto estável e, quando houver referência, incorpore os destaques factuais e ícones à parte inferior da imagem, com degradê suave e sem colar a captura como bloco. Confira o recorte com FAQ aberto e fechado; uma imagem estática não garante exibição condicional automática. Diferenças de pixels ou dimensões não bloqueiam a prévia; não presuma que produto ou enquadramento da imagem nova foram aprovados. A HomePro aprovada é referência de composição, não de conteúdo para outras ofertas.

Disponibilize a página pelo Hub para o usuário revisar computador e celular, com FAQ aberto e fechado. Assinaturas e presença do código de tracking não comprovam aparência, cliques, coleta ou publicação.

No celular, ajuste escala, posição e área da imagem final para manter o produto inteiro e identificável, sem cortar partes essenciais. O enquadramento salvo é ponto de partida, pois a proporção da imagem final pode mudar. Confira a página preparada com FAQ aberto e fechado; se necessário, prepare variante para celular. O usuário faz a revisão visual final no Hub.

O agente informa em `-Resumo` as alterações desta resposta, de forma curta e factual. O Hub exibe esse campo na revisão após receber a Response; resultados antigos sem resumo continuam disponíveis.

Na próxima Request, `dados.ultimaResponse` contém identificação, número, situação e resumo da última Response recebida para a mesma entrega, quando disponível. É contexto informativo e sua mudança não invalida um Request já enviado.

## Normalização opcional por dispositivo

O editor também permite colar diretamente uma imagem do produto para celular. Sem uma imagem móvel selecionada, a prévia usa a imagem do computador nos dois dispositivos; o botão de retorno à imagem do computador preserva o arquivo móvel salvo. Ao mudar uma imagem, revise e salve novamente o enquadramento. A Request FDP informa caminhos e identidades separadas quando as imagens diferem; a página-base deve preservar os respectivos arquivos e hashes como descrito abaixo.

No editor, salve o enquadramento e selecione computador, celular ou ambos em **Normalização opcional da imagem**. A Request de normalização é independente da Request de criação e não exige contas ou URLs. Ela registra as imagens atuais dos dois dispositivos, seus hashes, os ajustes e a seleção. O agente preserva o produto e os arquivos originais; estende o cenário apenas para os dispositivos solicitados e sinaliza qualquer limitação. Não presuma aprovação visual.

Para devolver PNG de até 5 MB por dispositivo, execute `scripts/presell-normalization-response.ps1 -RequestPath <request.json> -DesktopImage <png> -MobileImage <png> -ResponseNumber 1 -Resumo <texto>`, omitindo o parâmetro do dispositivo não solicitado. Ao usar o mesmo PNG nos dois dispositivos, informe-o nos dois parâmetros. O script cria uma pasta `resposta-NN` nova, copia os arquivos e grava a Response sem sobrescrever histórico. Para uma resposta parcial ou bloqueada, registre manualmente `situacao`, `resumo` e `pendencias` no contrato FDP, sem declarar resultado concluído.

O usuário clica em **Response normalização**. O Hub associa a resposta à solicitação, carrega apenas os dispositivos selecionados e solicita novo salvamento do enquadramento. A Request de criação subsequente identifica imagens por dispositivo quando diferentes; na página-base, copie os arquivos sem alterações para `assets/produto-modal.png` (computador) e `assets/produto-modal-mobile.png` (celular). A criação direta continua disponível, sem normalização.

## Lista de verificação da Response de criação

Para Requests com `checklistVersion: 1`, o agente registra uma lista JSON e passa seu caminho em `-VerificacaoPath` ao executar `scripts/presell-exchange-prepare.ps1`. Os oito campos abaixo são obrigatórios. `concluido` significa que o agente efetivamente executou a verificação; `previa` significa que os arquivos locais estão preparados para o Hub recebê-los. A aprovação visual continua sendo do usuário.

```json
{
  "imagem": {"situacao":"concluido","observacao":"Imagem utilizada e preservação do produto."},
  "preenchimento": {"situacao":"concluido","observacao":"Resultado da conferência das áreas preenchidas."},
  "enquadramento": {"situacao":"concluido","observacao":"Ajustes aplicados e eventuais adaptações."},
  "desktop_fechado": {"situacao":"concluido","observacao":"Conferência técnica."},
  "desktop_aberto": {"situacao":"concluido","observacao":"Conferência técnica e transição."},
  "celular_fechado": {"situacao":"concluido","observacao":"Conferência técnica."},
  "celular_aberto": {"situacao":"concluido","observacao":"Conferência técnica e acesso ao conteúdo."},
  "previa": {"situacao":"concluido","observacao":"Arquivos locais preparados para o Hub."}
}
```

Esses textos são exemplos de formato, não evidências. Preencha observações com o que foi feito. Se uma verificação não puder ser concluída, registre Response FDP `parcial` ou `bloqueada`, com suas pendências; não use `concluida`. Requests anteriores sem `checklistVersion` continuam aceitos.

## Verificação inicial de preenchimento

O editor estima a cobertura da imagem com o FAQ fechado para cada dispositivo usando proporções, posição e zoom da própria prévia. Quando há área descoberta e existe uma sugestão dentro dos limites do controle, o usuário pode aplicar e salvar o zoom sugerido no Hub. É uma estimativa geométrica: a página final pode ter dimensões diferentes, exigir ajustes e depender de revisão visual.

A preparação FDP deve usar exatamente a imagem e os valores de enquadramento da Request. Para alterar posição ou zoom depois do envio, salve o novo enquadramento no Hub e envie nova Request; o preparador recusa contexto com valores divergentes. Responses e páginas já existentes são preservadas.

### Referência opcional para os destaques

Na normalização, o usuário pode colar uma imagem de referência dos destaques para o FAQ aberto no computador. O Hub mantém a imagem por entrega em `referencias-faq-presell`, separada da imagem do produto, e informa `faqReference` na Request de normalização e em `assets.faqReference` na Request de criação quando disponível. O agente deve consultá-la para incorporar os destaques e ícones na parte inferior da imagem do computador, com transição suave, e verificar suas alegações nas fontes da oferta; a referência não autoriza inventar benefícios nem alterar o produto. Informe eventuais alterações geradas e deixe a revisão visual ao usuário. Requests antigos e entregas sem referência continuam válidos.

## Aprendizado: prévia utilizável e FAQ

Não encerre o trabalho apenas com uma Response parcial quando a correção estiver ao alcance do agente: corrija, teste e entregue a prévia pelo Hub. Registre bloqueios reais com transparência e preserve o histórico. Ao testar o FAQ aberto, confira a cobertura real da imagem, a estabilidade do produto e o acesso ao conteúdo em larguras amplas e reduzidas de computador e em celular. Uma altura baseada apenas na largura da viewport pode deixar a parte inferior descoberta; teste também as proporções intrínsecas e o enquadramento aprovado. A revisão visual final cabe ao usuário.

## Expansão do FAQ no modal

O modal cresce ao abrir o FAQ e retorna à altura compacta ao fechar. Não fixe a altura do cartão nem crie rolagem interna da coluna de texto. Nas dimensões usuais, o cartão aberto deve caber na área visível e a página deve permanecer sem rolagem. Preserve posição e escala da imagem ao expandir; no computador, a extensão da área visual deve apresentar transição suave e destaques factuais. Teste os quatro estados, altura do cartão, posição da imagem, acesso aos controles e ausência de rolagem nas dimensões usuais, incluindo computador mais estreito e celular. Em telas insuficientes, não esconda conteúdo nem controles: informe a limitação e deixe a revisão visual final com o usuário.

## Imagem normalizada aprovada com destaques

Use exatamente a imagem escolhida no Request, sem alterar seus bytes. Se ela já contém os destaques, revele sua parte inferior ao expandir o cartão, mantendo o produto na mesma posição e escala. Não substitua a imagem, não adicione textos, ícones, degradês ou outras camadas para recriar ou cobrir os destaques. Teste a exibição efetiva da parte inferior e a estabilidade do produto; a presença do arquivo por si só não comprova o resultado visual. O usuário faz a revisão visual final.

## Ponte da prévia robusta para contas

Após revisar a Response de página-base, o usuário escolhe **Usar esta prévia como base**. O Hub valida tarefa, entrega e tentativa, copia somente arquivos listados na Response para uma base isolada e registra sua assinatura junto à tentativa escolhida. Analisar, preparar ou emitir a Request de preparação por conta exige que a base, o caminho e a última prévia recebida continuem correspondendo. Ao receber nova tentativa, escolha novamente a base; não se altera a página aprovada anterior. A preparação por conta mantém o fluxo existente de confirmação e tracking; não publica. Um teste local de tags não comprova coleta, venda ou hospedagem.


## Captura da Pré-sell robusta

O botão Capturar imagens da oferta busca somente o favicon na página alcançada pelo link de afiliado. Não gera nem exibe capturas de computador ou celular no fluxo robusto; imagens antigas são preservadas. A captura original do pop-up permanece independente. O favicon disponível é incluído na Request da página-base; caso não exista, o usuário pode colá-lo ou marcar que a página não terá favicon. A página gerada deve referenciar o arquivo e incluí-lo na Response.

## Feedback nos links de afiliado

Novas Requests da pré-sell padrão pedem feedback de carregamento nos links de afiliado e testes isolados. Na revisão, o Hub lembra de conferir o feedback em computador e celular, inclusive no X quando ele levar à oferta. O lembrete é informativo e não adiciona confirmação ou bloqueio. A preparação de uma base robusta já aprovada continua preservando seu HTML.
