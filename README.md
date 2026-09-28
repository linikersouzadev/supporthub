# SupportHub

Plataforma de operação de suporte em monólito modular: React/TypeScript/Vite, Fastify e PostgreSQL/Prisma. O Bloco 6 acrescenta anexos privados às mensagens e ao histórico do Bloco 5.

## Escopo implementado

- Identidade, sessões opacas em cookie HttpOnly, Workspace, RBAC e auditoria.
- Clientes (`Organization`), empreendimentos (`Project`) e contatos externos (`Contact`).
- Chamados com numeração por Workspace, fila, filtros, classificação e responsável.
- Resposta pública registrada, nota interna e registro manual de mensagem recebida do cliente.
- Timeline ordenada por sequência, histórico importado da auditoria, triagem, atendimento, espera, resolução, fechamento e reabertura.
- Transações, controle de versão, idempotência de mensagens e isolamento de Workspace.
- Anexos privados: seleção no compositor, associação transacional, downloads temporários, validação de bytes e limpeza de pendências.

Respostas são **registradas** no SupportHub; ainda não há envio por WhatsApp/e-mail. Problemas técnicos/escalada entram no Bloco 7; conhecimento, treinamentos, SLA e relatórios continuam nas etapas posteriores.

## Preparar a máquina Windows

Use PowerShell dentro da raiz do repositório. Requisitos: Node 22.13+ ou Node 24 compatível, pnpm 12.3.4 e Docker Desktop com Docker Compose. O `packageManager` fixa a versão do pnpm dentro do projeto.

```powershell
Set-Location 'C:\Users\BuildMate\Documents\projetos\supporthub'
git status --short --branch
node --version
pnpm --version
docker info --format '{{.ServerVersion}}'
```

Confira se a branch contém o Bloco 4 e as alterações do Bloco 5. Clonar a branch padrão não integra automaticamente `feat/tickets-core`. Para esta entrega, siga [aplicação e commits do Bloco 6](docs/implementation/block-06-delivery.md).

Crie o ambiente somente se ainda não existir e revise as credenciais locais:

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
pnpm install --frozen-lockfile
if ($LASTEXITCODE -ne 0) { throw 'Falha na instalação.' }
pnpm storage:configure
if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar storage local.' }
docker compose up -d --wait --wait-timeout 120 postgres storage
if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL/storage não ficaram prontos.' }
pnpm build:packages
if ($LASTEXITCODE -ne 0) { throw 'Falha ao gerar e compilar os pacotes.' }
pnpm db:migrate:deploy
if ($LASTEXITCODE -ne 0) { throw 'Falha nas migrations. Não execute reset.' }
```

Pare API/web antes de aplicar migrations. A migração aditiva do Bloco 6 preserva os dados anteriores. `db:migrate:deploy` aplica as migrations versionadas; não solicita nome de migration nem apaga o banco. Use `db:migrate:dev` somente ao desenvolver uma nova alteração de schema.

Para um banco local novo, configure `BOOTSTRAP_*` no `.env` e execute:

```powershell
pnpm bootstrap:admin
if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar o administrador local.' }
```

## Iniciar a API e a interface

Após preparar os pacotes e o banco, abra dois terminais na raiz do projeto.

Terminal da API:

```powershell
pnpm --filter @supporthub/api dev
```

Terminal da interface:

```powershell
pnpm --filter @supporthub/web dev
```

Também é possível iniciar ambos com `pnpm dev`. Mantenha os terminais abertos.

| Serviço                     | Endereço local                |
| --------------------------- | ----------------------------- |
| Interface / login           | http://localhost:5173/login   |
| Chamados                    | http://localhost:5173/tickets |
| API                         | http://localhost:3333         |
| Saúde da API                | http://localhost:3333/health  |
| Prontidão / banco e storage | http://localhost:3333/ready   |

`WEB_ORIGIN` e `APP_URL` devem apontar para `http://localhost:5173` no desenvolvimento. `VITE_API_URL` aponta para `http://localhost:3333`. Use o mesmo hostname no navegador e nas URLs configuradas.

## Fluxo de atendimento

1. Crie o chamado com cliente ativo, tipo, canal, assunto e descrição. Prioridade e responsável são opcionais na abertura.
2. Inicie a triagem; defina prioridade e um responsável operacional ativo.
3. Inicie o atendimento e registre interações. Notas são internas; mensagens do cliente identificam quem fez o registro.
4. Para aguardar o cliente, informe motivo. Registrar a resposta recebida do cliente retoma o atendimento automaticamente.
5. Resolva com resumo interno. Erro e incidente exigem causa. Feche o chamado resolvido quando concluído.
6. Suporte pode reabrir um resolvido. Um fechado exige administrador ou gestor. Reabertura retorna à triagem e preserva os ciclos anteriores na timeline.

O estado `ESCALATED` é mantido para compatibilidade. Administrador ou gestor pode recuperar um legado escalado para triagem, com motivo. Novas escaladas ficam indisponíveis nesta etapa.

## Testes e validação

Siga [block-06-validation.md](docs/implementation/block-06-validation.md) para preparar banco e storage de teste. Após a preparação, execute:

```powershell
pnpm verify:block6 --e2e
if ($LASTEXITCODE -ne 0) { throw 'A validação falhou. Envie a primeira falha completa.' }
```

Esse gate exige integração real, compila antes do Playwright e usa contas e servidores próprios. `pnpm test` isoladamente pode pular integrações se as variáveis de teste não estiverem definidas; isso não valida o bloco. O registro da entrega está em [VALIDATION.md](VALIDATION.md).

## Arquitetura e contratos

- [Visão geral](docs/architecture/overview.md)
- [Escopo do Bloco 6](docs/specs/prompt-06-attachments-storage.md)
- [API de anexos](docs/api/ticket-attachments.md)
- [Escopo do Bloco 5](docs/specs/prompt-05-conversation-workflow.md)
- [Contrato da conversa e estados](docs/api/ticket-conversation.md)
- [ADR-010: timeline e histórico](docs/adr/ADR-010-ticket-timeline-history.md)
- [ADR-011: estados e concorrência](docs/adr/ADR-011-ticket-workflow.md)

`apps/api/src/modules/tickets` concentra os serviços de chamado/conversa. `packages/domain` contém regras puras de permissões e estados. `packages/db` mantém schema e migrations. `apps/web/src/features/tickets` contém fila, abertura e atendimento.

Identidade interna (`User`) permanece separada do contato externo (`Contact`). Workspace e autor são derivados da sessão. O header `x-workspace-id` é uma verificação adicional de coerência do contexto exibido, nunca uma autorização para selecionar outro tenant. A projeção pública da conversa continua autenticada.

## Problemas comuns

- `pnpm --version` não imprime nada: confira a instalação antes dos scripts do projeto; `where.exe pnpm.*` identifica wrappers duplicados.
- `P2021 / public.User does not exist`: confira a `DATABASE_URL` efetiva e aplique `pnpm db:migrate:deploy` nesse banco.
- Módulos compartilhados não encontrados ao iniciar a API isoladamente: execute `pnpm build:packages` na raiz.
- `TICKET_VERSION_CONFLICT`: outra operação alterou o chamado. Revise o estado recarregado e confirme novamente; os campos em edição são preservados.
- `WORKSPACE_CHANGED`: o Workspace da sessão mudou, inclusive em outra aba. Recarregue a página antes de continuar.
- Playwright informa porta ocupada: pare a API de desenvolvimento; o teste não reutiliza servidores existentes.

## Validar e operar o Bloco 6

O roteiro atualizado está em [block-06-validation.md](docs/implementation/block-06-validation.md). Ele prepara um PostgreSQL `_test` e um storage separado; `pnpm verify:block6 --e2e` executa migrations, checks, testes, build e Playwright usando apenas esse ambiente. O comando não altera as variáveis do terminal chamador.

Depois de `pnpm storage:configure`, suba `storage` para desenvolvimento e `storage-test` (perfil `test`) para validação. Configuração preenchida não prova que o bucket está pronto: use `pnpm storage:check`.

```powershell
pnpm attachments:cleanup
# Após revisar o relatório, executar um lote de pendências elegíveis:
pnpm attachments:cleanup --execute
# Ambiente de teste explícito:
pnpm attachments:cleanup --test
```

Por padrão, cleanup só inspeciona; não há agendamento automático. Evidências confirmadas não são apagadas. Contratos: [API de anexos](docs/api/ticket-attachments.md), ADR-012 e ADR-013. Consulte a evidência de testes da entrega antes de considerar os gates concluídos.
