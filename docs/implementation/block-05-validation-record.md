# Bloco 5 — Registro de validação

Data: 2026-09-17. Base: cópia corrigida do Bloco 4 enviada nesta conversa. O histórico Git atual da máquina do usuário não está disponível nesta cópia.

## Resultado desta entrega

O Bloco 5 está implementado. A aprovação completa depende dos testes com PostgreSQL nativo e navegador descritos abaixo; os testes do Bloco 4 já apresentados pelo usuário não substituem essa validação.

| Verificação executada | Resultado |
| --- | --- |
| `pnpm install --frozen-lockfile` | Dependências instaladas; versões externas do lockfile preservadas. |
| `pnpm db:generate` | Prisma Client 7.10.0 gerado. |
| `pnpm lint` | Passou. |
| `pnpm typecheck` | Passou, 8 tarefas bem-sucedidas, incluindo builds necessários dos pacotes compartilhados. |
| `pnpm build` | Passou, 5 tarefas bem-sucedidas. |
| `pnpm --filter @supporthub/domain test` | 10 testes passaram. |
| `pnpm --filter @supporthub/web test` | 14 testes passaram, incluindo conflito, rascunho, idempotência, visibilidade e troca de Workspace. |
| `pnpm --filter @supporthub/api exec vitest run src/app/build-app.test.ts src/config/env.test.ts src/modules/auth/password.service.test.ts` | 8 testes de unidade passaram. |
| `pnpm security:secrets` | Passou. |
| `playwright test --list`, com banco de testes configurado | 5 cenários reconhecidos em 2 arquivos; somente descoberta, sem execução no navegador. |

Total confirmado de testes de unidade/componente: **32**. Nenhum teste de integração foi contabilizado nesse total.

## Limites observados no ambiente de implementação

Não havia Docker/PostgreSQL nativo disponível. O schema engine do Prisma usado em `migrate deploy` encerrou com `fatal library error, lookup self`; não há aprovação de deploy de migrations neste ambiente.

Como verificação adicional, os cinco arquivos de migration foram aplicados como SQL em um banco PGlite descartável. A execução dos testes sobre seu adaptador de protocolo produziu erros como `unexpected commandComplete` e falhas em consultas posteriores a erros SQL provocados pelos próprios testes. Essa tentativa não aprovou a suíte de integração e não substitui PostgreSQL 17. Os testes de rollback e integridade foram mantidos, sem relaxar as asserções para contornar a falha.

O download do Chromium expirou nas tentativas disponíveis. Os testes Playwright foram escritos e enumerados, mas não executados. A auditoria de dependências do CI também permanece uma verificação a executar; o secret scan não equivale a essa auditoria.

## Gates ainda obrigatórios

Execute o roteiro [Validação do Bloco 5 no Windows](docs/implementation/block-05-validation.md), usando `supporthub_test` separado do desenvolvimento. Confirme:

- deploy das migrations e segundo deploy sem pendências;
- `pnpm test` completo, incluindo `conversation.integration.test.ts`, `ticket-history-migration.integration.test.ts` e as integrações anteriores, sem skip;
- concorrência, rollback conjunto de ticket/mensagem/evento/auditoria, isolamento de Workspace, idempotência e preservação do legado;
- `pnpm test:e2e:prepare` e os 5 cenários Playwright com seus próprios servidores;
- ciclo manual de atendimento, conflito entre abas, troca de Workspace e persistência após recarregar.

O CI contém os gates com PostgreSQL 17 e Chromium; nenhum resultado remoto de CI é alegado nesta entrega. Registre aqui os resultados reais do seu ambiente antes do commit de documentação.

Aplicação e seleção dos quatro commits: [Guia de entrega](docs/implementation/block-05-delivery.md).

## Atualização — execução no Windows em 2026-09-22

Fonte: saída do PowerShell enviada pelo usuário em `Texto colado(1).txt`, após os quatro commits do Bloco 5, com HEAD informado `ac00a18`. Esta execução complementa o registro do ambiente de implementação de 17/09; os resultados abaixo foram observados na máquina do usuário.

| Verificação | Resultado observado |
| --- | --- |
| PostgreSQL do Compose | Healthy. |
| Instalação com lockfile congelado e build dos pacotes | Passaram. |
| Deploy em `supporthub_test` | As cinco migrations foram aplicadas; o segundo deploy não encontrou pendências. |
| Lint e typecheck | Passaram; typecheck com 8 tarefas bem-sucedidas. |
| Domínio | 10 testes passaram. |
| Banco | 2 testes passaram, incluindo a migração de chamados legados com dados. |
| API | 33 testes passaram, incluindo os 13 de conversa e as integrações dos blocos anteriores. |
| Interface | 14 testes passaram. |
| Build | Passou, com aviso de tamanho do bundle. |
| Secret scan | Passou. |
| Preparação E2E e instalação do Chromium | Concluídas. O download se recuperou da primeira tentativa com timeout. |
| Playwright | 2 cenários passaram e 3 falharam na localização de controles. |

**59 testes de unidade, componente e integração passaram**, com as integrações executadas em PostgreSQL. Isso encerra a pendência de execução dessas suítes descrita no registro de 17/09, para a base testada pelo usuário.

Os dois cenários de conversa pararam em `getByLabel('Prioridade', { exact: true })`. No markup atual, o `select` fica dentro do `label`, e a busca pelo texto completo do rótulo também considera o texto das opções. A correção usa o papel `combobox` e seu nome acessível exato para prioridade e responsável.

O cenário de clientes encontrou dois botões para a busca parcial `Adicionar`. A correção delimita as regiões de empreendimentos e contatos e usa nomes exatos. A verificação do empreendimento procura a célula da tabela; a edição do contato localiza a linha pelo campo rotulado, pois o nome deixa de ser texto da célula durante a edição.

A correção preserva os cinco cenários, suas verificações de persistência e a verificação de autorização 403. Não há aumento de timeout, skip ou mudança de regra do produto. Lint dos arquivos E2E, typecheck da interface e descoberta dos cinco cenários passaram após a alteração. A execução desses cenários corrigidos no navegador permanece pendente: a tentativa de instalar o navegador no ambiente de implementação recebeu um arquivo inválido para extração.

Pendências atuais: repetir os cinco E2E após a correção, teste manual do fluxo, auditoria de dependências e resultado do CI. Nenhum desses itens é considerado aprovado por este registro.
