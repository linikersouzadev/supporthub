# SupportHub

Plataforma de operação de suporte em monólito modular: React/TypeScript/Vite, Fastify e PostgreSQL/Prisma. O Bloco 5 acrescenta conversa, timeline e ciclo de atendimento ao núcleo de chamados do Bloco 4.

## Escopo implementado

- Identidade, sessões opacas em cookie HttpOnly, Workspace, RBAC e auditoria.
- Clientes (`Organization`), empreendimentos (`Project`) e contatos externos (`Contact`).
- Chamados com numeração por Workspace, fila, filtros, classificação e responsável.
- Resposta pública registrada, nota interna e registro manual de mensagem recebida do cliente.
- Timeline ordenada por sequência, histórico importado da auditoria, triagem, atendimento, espera, resolução, fechamento e reabertura.
- Transações, controle de versão, idempotência de mensagens e isolamento de Workspace.

Respostas são **registradas** no SupportHub; ainda não há envio por WhatsApp/e-mail. Anexos pertencem ao Bloco 6. Problemas técnicos/escalada entram no Bloco 7; conhecimento, treinamentos, SLA e relatórios continuam nas etapas posteriores.

## Preparar a máquina Windows

Use PowerShell dentro da raiz do repositório. Requisitos: Node 22.13+ ou Node 24 compatível, pnpm 12.3.4 e Docker Desktop com Docker Compose. O `packageManager` fixa a versão do pnpm dentro do projeto.

```powershell
Set-Location 'C:\Users\BuildMate\Documents\projetos\supporthub'
git status --short --branch
node --version
pnpm --version
docker info --format '{{.ServerVersion}}'
```

Confira se a branch contém o Bloco 4 e as alterações do Bloco 5. Clonar a branch padrão não integra automaticamente `feat/tickets-core`. O procedimento de aplicação e commits está em [docs/implementation/block-05-delivery.md](docs/implementation/block-05-delivery.md).

Crie o ambiente somente se ainda não existir e revise as credenciais locais:

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
pnpm install --frozen-lockfile
if ($LASTEXITCODE -ne 0) { throw 'Falha na instalação.' }
docker compose up -d --wait --wait-timeout 60 postgres
if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL não ficou pronto.' }
pnpm build:packages
if ($LASTEXITCODE -ne 0) { throw 'Falha ao gerar e compilar os pacotes.' }
pnpm db:migrate:deploy
if ($LASTEXITCODE -ne 0) { throw 'Falha nas migrations. Não execute reset.' }
```

A API deve estar parada ao aplicar a migração do Bloco 5. `db:migrate:deploy` aplica as migrations versionadas; não solicita nome de migration nem apaga o banco. Use `db:migrate:dev` somente ao desenvolver uma nova alteração de schema.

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

| Serviço           | Endereço local                |
| ----------------- | ----------------------------- |
| Interface / login | http://localhost:5173/login   |
| Chamados          | http://localhost:5173/tickets |
| API               | http://localhost:3333         |
| Saúde da API      | http://localhost:3333/health  |
| Prontidão / banco | http://localhost:3333/ready   |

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

O roteiro completo está em [docs/implementation/block-05-validation.md](docs/implementation/block-05-validation.md), incluindo PowerShell com restauração de variáveis, banco de teste e Playwright. O registro das execuções desta entrega está em [VALIDATION.md](VALIDATION.md).

```powershell
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

`pnpm test` só executa as integrações quando `TEST_DATABASE_URL` está definida. Sua ausência **não valida** banco, transações nem isolamento. Testes que criam/removem dados exigem nome de banco terminado em `_test`, podendo incluir um sufixo de execução. O CI utiliza `supporthub_test` com PostgreSQL 17.

O Playwright usa API própria em 3333 e interface de build em 4173, sempre com banco de teste. Pare os servidores de desenvolvimento antes de executá-lo. Prepare contas sintéticas com `pnpm test:e2e:prepare`; não reutilize a conta pessoal de desenvolvimento.

## Arquitetura e contratos

- [Visão geral](docs/architecture/overview.md)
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
