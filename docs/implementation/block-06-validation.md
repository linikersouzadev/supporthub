# Bloco 6 — Preparação e validação no Windows

Execute na raiz do seu repositório, depois de aplicar os patches. Pare API e interface com Ctrl+C antes das migrations e do Playwright. Use o mesmo terminal PowerShell para esta preparação.

## 1. Dependências e serviços locais

```powershell
Set-Location 'C:\Users\BuildMate\Documents\projetos\supporthub'
node --version
pnpm --version
docker info --format '{{.ServerVersion}}'
if ($LASTEXITCODE -ne 0) { throw 'Abra o Docker Desktop e aguarde o serviço iniciar.' }

pnpm install --frozen-lockfile
if ($LASTEXITCODE -ne 0) { throw 'Falha ao instalar as dependências.' }
pnpm storage:configure
if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar as variáveis locais de storage.' }

docker compose --profile test up -d --wait --wait-timeout 120 postgres storage storage-test
if ($LASTEXITCODE -ne 0) { throw 'Os serviços não ficaram prontos. Confira docker compose --profile test ps.' }
```

Node 24 e pnpm 12.3.4 são os usados no gate CI. Nenhuma atualização geral de dependências é necessária. `storage:configure` preenche somente valores ausentes/vazios e não imprime segredos. O `.env` permanece local. Se você usa porta/credenciais próprias no PostgreSQL, mantenha DATABASE_URL e TEST_DATABASE_URL coerentes com elas.

O primeiro pull de Garage ainda precisa ser verificado no Docker: a entrega fixa `dxflrs/garage:v2.3.0`, conforme a documentação oficial, mas seu download/boot não foi executado no ambiente de desenvolvimento desta entrega. Falha no pull/boot é bloqueio real do gate; não a contorne usando storage público ou desabilitando a integração.

## 2. Criar o banco de testes se necessário

O bloco abaixo corresponde às credenciais locais padrão do projeto e não remove nenhum banco.

```powershell
$bloco6BancoExiste = docker compose exec -T postgres psql -U supporthub -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname = 'supporthub_test';"
if ($LASTEXITCODE -ne 0) { throw 'Falha ao consultar o banco de testes.' }
if (($bloco6BancoExiste -join '').Trim() -ne '1') {
    docker compose exec -T postgres createdb -U supporthub -O supporthub supporthub_test
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao criar supporthub_test.' }
}
```

O bucket de testes é `supporthub-test` no serviço/volume `storage-test`, porta 3904. Não compartilha volume nem chaves com `supporthub-dev`, porta 3900. Banco e storage de testes são explícitos: não há fallback para desenvolvimento.

## 3. Executar os gates do bloco

```powershell
pnpm verify:block6 --e2e
if ($LASTEXITCODE -ne 0) { throw 'A validação falhou. Envie a primeira falha completa; ainda não conclua o bloco.' }
```

O comando lê o `.env`, respeita valores explícitos do processo e cria um ambiente filho com DATABASE_URL e S3_* apontando apenas para TEST_DATABASE_URL/TEST_S3_*. As variáveis do terminal chamador não são alteradas, inclusive em falha. O comando:

1. Gera Prisma Client e compila os pacotes compartilhados.
2. Verifica o bucket real de testes e aplica migrations no banco de testes.
3. Executa lint, typecheck e testes, incluindo integrações anteriores.
4. Compila API/web e executa o secret scan.
5. Prepara administrador/analista E2E com senhas temporárias, instala Chromium e executa os sete cenários Playwright.

As integrações de anexos não podem ser skipped nesse gate: `REQUIRE_ATTACHMENT_INTEGRATION=true` exige PostgreSQL e TEST_S3. O Playwright inicia seus próprios servidores em 3333/4173, com `reuseExistingServer=false`, e aguarda `/ready` incluindo storage. Não reutiliza seu servidor de desenvolvimento.

Devem aparecer executando `attachments.integration.test.ts`, `s3-storage.integration.test.ts`, `attachment-migration.integration.test.ts`, `conversation.integration.test.ts`, as migrações anteriores e `e2e/attachments.spec.ts`. `verify:block6` sem `--e2e` omite somente o navegador. `--integration` serve para um diagnóstico parcial; não é o aceite completo.

Também execute `pnpm security:audit` para o gate de dependências. O scanner local procura padrões de credenciais e não substitui a auditoria de dependências.

## 4. Atualizar o banco de desenvolvimento

Depois dos gates, aplique a mesma migration no banco normal. O bloco preserva/restaura qualquer DATABASE_URL que já estivesse no terminal; dentro do try, a configuração vem do seu `.env`.

```powershell
$bloco6DatabaseAnterior = [Environment]::GetEnvironmentVariable('DATABASE_URL', 'Process')
try {
    Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
    pnpm db:migrate:deploy
    if ($LASTEXITCODE -ne 0) { throw 'Falha na migration do banco de desenvolvimento.' }
    pnpm storage:check
    if ($LASTEXITCODE -ne 0) { throw 'O bucket de desenvolvimento não está acessível.' }
}
finally {
    [Environment]::SetEnvironmentVariable('DATABASE_URL', $bloco6DatabaseAnterior, 'Process')
}
```

Confirme na saída `database "supporthub"`, não `supporthub_test`, se está usando os nomes padrão. A nova migration é `20260924010000_add_ticket_attachments`. Execute `pnpm db:migrate:deploy` novamente no mesmo ambiente para conferir que não há pendências; não use reset nem edite migrations antigas.

## 5. Teste manual

Inicie `pnpm dev` na raiz. Se houver variáveis DATABASE_URL/S3_* antigas no terminal, abra um novo PowerShell para usar os valores do `.env`.

No chamado, escreva texto, escolha modalidade, selecione um TXT/LOG/PNG/PDF válido e aguarde “Pronto”. Publique, recarregue a página e baixe o arquivo tanto na mensagem quanto em “Arquivos do chamado”. Confirme os bytes e o nome. Nota interna não pode aparecer no contrato `audience=PUBLIC`. Arquivo inválido apresenta erro sem publicar mensagem.

Com arquivos selecionados, a modalidade fica bloqueada; remova as pendências para trocar. Durante upload, Workspace/logout ficam bloqueados. Analista pode consultar/baixar, sem upload. RESOLVED permite somente nova nota, CLOSED não permite nova publicação, mas preserva download histórico.

## 6. Limpeza de pendências

```powershell
# Apenas relatório no ambiente de testes:
pnpm attachments:cleanup --test
# Executar um lote de até cem pendências elegíveis:
pnpm attachments:cleanup --test --execute
```

Sem `--test`, utiliza explicitamente o ambiente normal. Sem `--execute`, não exclui. Repita os lotes se houver mais candidatos. O relatório apresenta candidates, expired, deleted, failures e dryRun. Falhas retornam exit code 1 e mantêm o registro para nova tentativa. Não há remoção de anexos confirmados nem agendamento automático.

## Diagnóstico

- `Configure attachment storage`: execute `storage:configure` e confira os campos do `.env`; não envie segredos no chat.
- `/ready` 503: confirme postgres/storage healthy e `storage:check`; `/health` sozinho não prova acesso ao bucket.
- `ATTACHMENT_OBJECT_MISSING`: a metadata existe, mas falta o objeto. Preserve o requestId para investigar; não publique uma URL arbitrária.
- `UPLOAD_IN_PROGRESS`: tente novamente com a mesma chave. Conflito de estado/expiração requer remover e reenviar o arquivo.
- Erro de assinatura: confira região, relógio do sistema e endpoint público; não altere URLs assinadas manualmente.
- `WORKSPACE_REQUIRED` após desativação de membership: o Bloco 5 limpa o Workspace ativo. Selecione um Workspace ainda autorizado; reativar membership não seleciona automaticamente o anterior.
