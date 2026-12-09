# Base de Dados Local de Campanhas

<!-- hub-version:start -->
## Versão atual: v1.434.0

Fonte única: [VERSION](VERSION). Mudanças: [CHANGELOG](CHANGELOG.md).
A mesma versão aparece junto ao título das telas e no título da aba do navegador.
<!-- hub-version:end -->

Para preparar a próxima entrega, use `node scripts/set-version.mjs patch "Descrição das mudanças"`.
Use `minor` para funcionalidades compatíveis e `major` para mudanças incompatíveis.
Veja [o fluxo de versionamento](docs/versioning.md). O comando não faz stage, commit, tag ou push.

Painel local, sem servidor externo, para consolidar o histórico do Excel com as atualizações diárias do manifesto MCC.

Padrão visual de links: links de texto do conteúdo do Hub usam azul claro `#9bcaff`, inclusive após visitados; ao passar o mouse, usam `#d3e8ff`. Links apresentados como botões e a navegação lateral mantêm seus estilos próprios. Em novas telas e componentes, adote esse padrão e preserve o foco de teclado visível.

O código e os pacotes de publicação do Tracking estão em [tracking-mvp/](tracking-mvp/README.md). O Hub continua rodando localmente; a publicação dos componentes do Tracking segue o procedimento específico de cada pacote.

O Hub inteiro é servido por `scripts/serve-panel.ps1`, usando somente o Windows
PowerShell. A execução não depende do Codex nem de um runtime Python. Todas as
telas existentes em `dist/` usam o mesmo processo local. O motor de Pre-Sell fica
versionado em `presell-engine/`, com as proteções de validação e não sobrescrita.
O endereço permanece fixo em `http://127.0.0.1:8765/`, pois o IndexedDB do
navegador é isolado por origem; trocar a porta faria a base existente parecer vazia.

## Abrir o painel sem o Codex

Dê um duplo clique em `Iniciar Hub.lnk` para abrir o painel com o ícone do sistema, ou em `iniciar-painel.cmd`. O atalho usa o mesmo iniciador, que liga o servidor somente neste computador e abre o endereço local no navegador. O Codex pode permanecer fechado. Se a pasta do projeto for movida, execute `powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\create-panel-shortcut.ps1` para atualizar o caminho do atalho.

### ZIP executado fora de `C:\Users\<perfil>`

O painel pode iniciar mesmo quando o projeto foi extraído em outro local. A pasta de produtos continua sendo detectada automaticamente no caminho padrão do usuário; para recursos de Pre-Sell em instalações fora desse padrão, crie `data-local\products-root.txt` ao lado de `iniciar-painel.cmd` e informe nele o caminho completo da pasta local de produtos. Essa pasta deve conter `template\presell-cookie-base`. Não informe a pasta `template` diretamente. Sem essa configuração, o painel e as demais telas continuam disponíveis, mas as operações de Pre-Sell que dependem dessa pasta informarão como configurá-la.

## Fluxo

1. **Atualizar base pelo Excel** importa a carga histórica inicial, incluindo abas visíveis e ocultas.
2. **Carregar manifesto** acrescenta D menos um usando `campanha + data` como chave lógica.
3. Registros idênticos não são duplicados.
4. Divergências são apresentadas antes de substituir valores existentes.
5. A base consolidada fica no armazenamento local do navegador.
6. **Baixar base JSON** cria uma cópia portátil para backup.
7. **Produtos testados** consolida campanhas ativas e históricas pelo nome do produto e é atualizado a cada manifesto.
8. **Remover da lista** é reversível: oculta o produto no cadastro sem apagar campanhas ou registros diários.
9. **Excluir ocultos permanentemente** baixa uma cópia de recuperação e, após confirmação, remove da base as campanhas e os registros diários ocultos.
10. O catálogo de produtos é uma segunda base local: guarda nomes personalizados, datas oficiais e itens ocultos sem alterar métricas.
11. **Editar nome** altera apenas o texto exibido; **Baixar catálogo** e **Carregar catálogo** permitem transportar esse cadastro separadamente.

## Estrutura da base

- `campanhas`: nomes da MCC, nomes de exibição e situação ativa/histórica.
- `diario`: métricas por campanha e data.
- `campos_operacionais`: ROI, investimento atual, limite de teste e valor restante.
- `importacoes`: histórico de cargas do Excel e de manifestos.

## Manutenção do código

Consulte [o guia de manutenção](docs/maintenance.md) para localizar fontes, responsabilidades e testes. O conhecimento técnico canônico está em [.agents/skills/painel-operacao-google-ads/SKILL.md](.agents/skills/painel-operacao-google-ads/SKILL.md), não na cópia global da skill.

Para consultar o padrão e o inventário de avisos de erro das telas, veja [Avisos de erro](docs/avisos-de-erros.md).

O formato das respostas dos chats que trabalham neste repositório está em [Padrão de resposta ao usuário](docs/padrao-de-resposta.md). Para deploy manual do Tracking MVP, consulte [o padrão de deploy](tracking-mvp/deploy/PADRAO-DEPLOY-SERVIDOR.md) e o README específico do pacote.

Para novas implementações, comece por [Regras para novas implementações](docs/maintenance.md#regras-para-novas-implementações) e [Roteiro de execução](docs/maintenance.md#roteiro-de-execução). O guia define os limites entre domínio, view, template, adaptador, storage e serviço, como integrar uma tela e o checklist de preservação/testes. [AGENTS.md](AGENTS.md) registra as instruções de entrada para agentes que mantêm este repositório.

O Preparador MCC também é gerado pelo build: edite `src/preparador-MCC/index.html` e execute `node build.mjs`. A saída continua em `dist/preparador-MCC/index.html`, servida na mesma rota `/preparador-MCC/`; não edite essa cópia gerada.

## Privacidade dos dados

O diretório `data-local` e arquivos Excel, CSV, manifestos e bases exportadas são ignorados pelo Git. O repositório deve conter somente o código da ferramenta e sua documentação.

Execute `node build.mjs` sem manifesto para gerar uma distribuição limpa para versionamento. Um manifesto só deve ser informado ao construtor em demonstrações locais que não serão publicadas.
