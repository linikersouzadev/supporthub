# Aplicar o Bloco 5 e criar os commits

A entrega foi construída a partir da cópia corrigida do Bloco 4 fornecida na conversa. Essa cópia não contém o histórico Git atual da sua máquina; nenhum commit, push ou merge foi criado no seu repositório. O ZIP inclui código de referência em `supporthub/`, um patch completo e quatro patches para selecionar os commits.

## 1. Conferir a base e criar a branch

Na raiz do repositório Windows:

```powershell
git status --short --branch
git --no-pager log --oneline --decorate -8
git fetch origin
if ($LASTEXITCODE -ne 0) { throw 'Falha ao atualizar referências do remoto.' }
```

Preserve modificações locais e revise o diff antes de trocar de branch. Não use reset, clean ou stash automático. A imagem enviada mostrou o Bloco 4 em `feat/tickets-core`, quatro commits à frente de `master`; não comprova um merge posterior.

Se o Bloco 4 ainda está nessa branch e a branch do Bloco 5 ainda não existe:

```powershell
git switch feat/tickets-core
if ($LASTEXITCODE -ne 0) { throw 'Não foi possível selecionar a base do Bloco 4.' }
git pull --ff-only origin feat/tickets-core
if ($LASTEXITCODE -ne 0) { throw 'A base precisa de revisão; não force a atualização.' }
git rev-parse HEAD
git switch -c feat/ticket-conversation-workflow
if ($LASTEXITCODE -ne 0) { throw 'Confira se a branch já existe antes de continuar.' }
```

Se `feat/ticket-conversation-workflow` já existe, examine-a e use `git switch feat/ticket-conversation-workflow`, sem recriar à força. Se o Bloco 4 foi integrado a `master`, use essa integração verificada como base. Registre o hash real exibido por `git rev-parse HEAD`.

## 2. Extrair fora do repositório e aplicar

Salve o ZIP fora do repositório para não incluí-lo nos commits. O exemplo considera a pasta Downloads. A extração usa uma pasta externa com timestamp para não colidir com extrações anteriores.

```powershell
$bloco5Zip = Join-Path $env:USERPROFILE 'Downloads\supporthub_bloco5_v0.5.0.zip'
$bloco5Destino = Join-Path (Split-Path (Get-Location).Path -Parent) ('supporthub-bloco5-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
Expand-Archive -LiteralPath $bloco5Zip -DestinationPath $bloco5Destino -ErrorAction Stop
$bloco5Patch = Join-Path $bloco5Destino 'patches\supporthub_bloco5.patch'

git apply --reverse --check $bloco5Patch 2>$null
if ($LASTEXITCODE -eq 0) {
    Write-Host 'O Bloco 5 já está aplicado nesta cópia.'
}
else {
    git apply --check $bloco5Patch
    if ($LASTEXITCODE -ne 0) { throw 'O patch difere dos arquivos atuais. Preserve a saída e compare os arquivos indicados.' }
    git apply $bloco5Patch
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao aplicar o patch.' }
}
git status --short
git --no-pager diff --stat
git diff --check
```

`git apply --check` evita aplicar uma base incompatível. Não use `--reject`, substituição integral de pasta ou descarte das suas mudanças para forçar a aplicação. A pasta `supporthub/` do ZIP serve como referência para comparação; não contém `.git`, `.env`, dependências ou build.

## 3. Validar antes dos commits

Execute [block-05-validation.md](block-05-validation.md). Ele prepara o banco isolado, aplica migrations, executa lint/typecheck/test/build e Playwright, restaura variáveis e indica o teste manual. Nenhum resultado do Bloco 4 substitui esses gates.

## 4. Selecionar e revisar quatro commits

Os arquivos já estarão atualizados. `git apply --cached` abaixo seleciona somente os trechos correspondentes no índice do Git; não reaplica as alterações à pasta de trabalho. Os patches são sequenciais: a atualização do CI foi repartida entre os dois primeiros para acompanhar as dependências.

Antes de iniciar, confirme que não existe conteúdo alheio já preparado no índice:

```powershell
git diff --cached --quiet
if ($LASTEXITCODE -ne 0) { throw 'Há mudanças já preparadas. Revise-as antes de selecionar os commits do Bloco 5.' }
```

Commit 1 — banco, política de estados e permissões, migração e teste do histórico. Inclui limpeza das novas FKs nas fixtures antigas, banco isolado no CI e dependências de typecheck:

```powershell
git apply --cached --check (Join-Path $bloco5Destino 'patches\01-domain-database.patch')
if ($LASTEXITCODE -ne 0) { throw 'O índice não corresponde à base esperada do primeiro commit.' }
git apply --cached (Join-Path $bloco5Destino 'patches\01-domain-database.patch')
if ($LASTEXITCODE -ne 0) { throw 'Falha ao selecionar o primeiro commit.' }
git diff --cached --check
git --no-pager diff --cached
git status --short
```

Após revisar:

```powershell
git commit -m "feat(tickets): add conversation schema and workflow policy"
```

Commit 2 — API transacional, idempotência, timeline, comandos e testes, com preparação das identidades E2E:

```powershell
git apply --cached --check (Join-Path $bloco5Destino 'patches\02-api-workflow.patch')
if ($LASTEXITCODE -ne 0) { throw 'O índice não corresponde ao segundo commit.' }
git apply --cached (Join-Path $bloco5Destino 'patches\02-api-workflow.patch')
if ($LASTEXITCODE -ne 0) { throw 'Falha ao selecionar o segundo commit.' }
git diff --cached --check
git --no-pager diff --cached
git status --short
```

Após revisar:

```powershell
git commit -m "feat(tickets): add transactional conversation and lifecycle API"
```

Commit 3 — tela de atendimento, contexto de Workspace, testes de componente e E2E:

```powershell
git apply --cached --check (Join-Path $bloco5Destino 'patches\03-web-conversation.patch')
if ($LASTEXITCODE -ne 0) { throw 'O índice não corresponde ao terceiro commit.' }
git apply --cached (Join-Path $bloco5Destino 'patches\03-web-conversation.patch')
if ($LASTEXITCODE -ne 0) { throw 'Falha ao selecionar o terceiro commit.' }
git diff --cached --check
git --no-pager diff --cached
git status --short
```

Após revisar:

```powershell
git commit -m "feat(tickets): add conversation UI and workflow interactions"
```

Commit 4 — contratos, ADRs, setup Windows, validação e guia de entrega:

```powershell
git apply --cached --check (Join-Path $bloco5Destino 'patches\04-documentation.patch')
if ($LASTEXITCODE -ne 0) { throw 'O índice não corresponde ao quarto commit.' }
git apply --cached (Join-Path $bloco5Destino 'patches\04-documentation.patch')
if ($LASTEXITCODE -ne 0) { throw 'Falha ao selecionar o quarto commit.' }
git diff --cached --check
git --no-pager diff --cached
git status --short
```

Após revisar e acrescentar ao registro de validação os resultados reais do seu Windows:

```powershell
git add VALIDATION.md
git --no-pager diff --cached
git commit -m "docs(tickets): document conversation workflow and validation"
git --no-pager log --oneline --graph --decorate -10
git status --short --branch
```

Se um commit falhar, resolva a causa antes do próximo. Não use `git add .` para incorporar alterações desconhecidas, não recrie os commits do Bloco 4 e não faça force-push. Publicação da branch/PR e merge são passos posteriores; não estão incluídos nesta entrega.
