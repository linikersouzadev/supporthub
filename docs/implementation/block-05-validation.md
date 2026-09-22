# Validação do Bloco 5 no Windows

Use PowerShell na raiz do repositório. Pare API/interface antes das migrations e do Playwright. Preserve o `.env` de desenvolvimento. Este roteiro usa os nomes/credenciais locais padrão do Compose; ajuste a conexão se seu `.env` foi personalizado.

## Preparar banco de testes

```powershell
docker compose up -d --wait --wait-timeout 60 postgres
if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL não ficou pronto.' }

$bloco5BancoExiste = docker compose exec -T postgres psql -U supporthub -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname = 'supporthub_test';"
if ($LASTEXITCODE -ne 0) { throw 'Falha ao consultar os bancos.' }
if (($bloco5BancoExiste -join '').Trim() -ne '1') {
    docker compose exec -T postgres createdb -U supporthub -O supporthub supporthub_test
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao criar supporthub_test.' }
}
```

## Executar os gates

O bloco restaura os valores anteriores das variáveis, inclusive se um comando falhar. Os e-mails sintéticos são exclusivos do E2E e não precisam ser suas contas locais.

```powershell
$bloco5Variaveis = @(
    'DATABASE_URL', 'TEST_DATABASE_URL',
    'E2E_ADMIN_EMAIL', 'E2E_ADMIN_PASSWORD',
    'E2E_ANALYST_EMAIL', 'E2E_ANALYST_PASSWORD'
)
$bloco5AmbienteAnterior = @{}
foreach ($bloco5Nome in $bloco5Variaveis) {
    $bloco5AmbienteAnterior[$bloco5Nome] = [Environment]::GetEnvironmentVariable($bloco5Nome, 'Process')
}

try {
    $env:TEST_DATABASE_URL = 'postgresql://supporthub:supporthub@localhost:5432/supporthub_test?schema=public'
    $env:DATABASE_URL = $env:TEST_DATABASE_URL
    $env:E2E_ADMIN_EMAIL = 'block5-admin-e2e@example.test'
    $env:E2E_ADMIN_PASSWORD = [Guid]::NewGuid().ToString('N')
    $env:E2E_ANALYST_EMAIL = 'block5-analyst-e2e@example.test'
    $env:E2E_ANALYST_PASSWORD = [Guid]::NewGuid().ToString('N')

    pnpm install --frozen-lockfile
    if ($LASTEXITCODE -ne 0) { throw 'Falha na instalação.' }
    pnpm build:packages
    if ($LASTEXITCODE -ne 0) { throw 'Falha nos pacotes compartilhados.' }
    pnpm db:migrate:deploy
    if ($LASTEXITCODE -ne 0) { throw 'Falha nas migrations do banco de testes.' }
    pnpm db:migrate:deploy
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao verificar deploy sem migrations pendentes.' }
    pnpm lint
    if ($LASTEXITCODE -ne 0) { throw 'Lint falhou.' }
    pnpm typecheck
    if ($LASTEXITCODE -ne 0) { throw 'Typecheck falhou.' }
    pnpm test
    if ($LASTEXITCODE -ne 0) { throw 'Testes falharam. Preserve a primeira falha completa.' }
    pnpm build
    if ($LASTEXITCODE -ne 0) { throw 'Build falhou.' }
    pnpm security:secrets
    if ($LASTEXITCODE -ne 0) { throw 'Verificação de segredos falhou.' }
    pnpm test:e2e:prepare
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar as contas sintéticas.' }
    pnpm --filter @supporthub/web exec playwright install chromium
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao instalar Chromium para E2E.' }
    pnpm test:e2e
    if ($LASTEXITCODE -ne 0) { throw 'Playwright falhou. Preserve a saída e os artefatos.' }
}
finally {
    foreach ($bloco5Nome in $bloco5Variaveis) {
        [Environment]::SetEnvironmentVariable($bloco5Nome, $bloco5AmbienteAnterior[$bloco5Nome], 'Process')
    }
}
```

`tickets.integration.test.ts`, `conversation.integration.test.ts`, `ticket-history-migration.integration.test.ts` e as integrações anteriores precisam executar, sem skip. O teste de migração cria um schema exclusivo dentro do banco de testes, aplica os quatro blocos anteriores, cria histórico legado e aplica o Bloco 5; remove somente esse schema ao terminar.

O Playwright testa autenticação, clientes, abertura/classificação do Bloco 4, ciclo completo e restrições do analista. Ele sobe seus próprios servidores, com `DATABASE_URL=TEST_DATABASE_URL`, `WEB_ORIGIN`/`APP_URL` em 4173. Porta 3333 ocupada é erro; não reaproveita silenciosamente sua API de desenvolvimento.

## Aplicar ao banco de desenvolvimento

Depois dos gates, ainda com API parada, use o `.env` local. Se havia um override antigo de `DATABASE_URL` no terminal, confira se ele aponta ao banco de desenvolvimento antes de continuar.

```powershell
pnpm db:migrate:deploy
if ($LASTEXITCODE -ne 0) { throw 'Migration de desenvolvimento falhou. Não execute reset.' }
```

Migration nova: `20260916170000_add_ticket_conversation_workflow`. Ela aplica DDL e importação de histórico numa transação. Não altere migrations anteriores. Para dados importantes, mantenha o backup habitual antes da janela de atualização.

Inicie os servidores em dois terminais conforme o README e faça o teste manual:

1. Abra um chamado antigo e confira proveniência da auditoria e evento de inicialização.
2. Crie um chamado, entre em triagem, defina prioridade/responsável e inicie atendimento.
3. Registre nota interna, resposta pública e mensagem recebida do cliente.
4. Aguarde o cliente com motivo; registre a resposta recebida e confira retomada automática.
5. Resolva, feche e reabra como administrador/gestor; recarregue e confira histórico e contador.
6. Com duas abas no mesmo chamado, tente confirmar uma ação sobre versão antiga. O conflito deve preservar os campos para revisão.
7. Troque Workspace e confirme que histórico e rascunho anteriores desaparecem; uma aba antiga deve receber `WORKSPACE_CHANGED` ao operar no contexto desatualizado.

Confirme `/health` e `/ready`. Só então conclua os commits e considere o Bloco 5 validado no seu ambiente.
