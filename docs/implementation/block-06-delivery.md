# Bloco 6 — Aplicação e commits

Base: os 166 arquivos de código do `supporthub(1).zip` fornecido, equivalentes ao snapshot anterior `supporthub.zip`. O usuário confirmou o Bloco 5 implementado, testado e commitado. O ZIP não contém o Git atual da sua máquina; esta entrega não inventa um novo hash de base nem publica commits no remoto.

O pacote de entrega contém código completo em `supporthub/`, patch agregado e cinco patches incrementais em `patches/`, além de scripts PowerShell e checksums. O código completo serve como referência; aplique o patch ao repositório existente para preservar seu histórico e `.env`.

## Aplicar

Extraia o pacote para uma pasta ao lado do repositório, nunca sobre o `.git`. Pare API/web. Garanta que suas mudanças anteriores estejam commitadas ou guardadas conscientemente. O script não faz stash, reset, merge nem limpeza.

```powershell
Set-Location 'C:\Users\BuildMate\Documents\projetos\supporthub'
$bloco6Pacote = Join-Path $env:USERPROFILE 'Downloads\supporthub_bloco6_v0.6.0.zip'
$bloco6Destino = Join-Path (Split-Path (Get-Location).Path -Parent) ('supporthub-bloco6-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
if (-not (Test-Path -LiteralPath $bloco6Pacote -PathType Leaf)) { throw 'Localize o ZIP em Downloads antes de continuar.' }
Expand-Archive -LiteralPath $bloco6Pacote -DestinationPath $bloco6Destino -ErrorAction Stop
& (Join-Path $bloco6Destino 'APLICAR.ps1') -Repositorio (Get-Location).Path
```

`APLICAR.ps1` valida patch, índice e alterações locais, cria `feat/ticket-attachments` a partir da base atual e aplica somente o patch agregado. Replay completo é reconhecido. Aplicação parcial/incompatível para com diagnóstico, sem sobrescrever arquivos. Em caso de política de execução bloqueada na máquina de trabalho, não altere a política corporativa: use os comandos Git equivalentes descritos no LEIA-ME do pacote.

## Validar antes dos commits

Siga [block-06-validation.md](block-06-validation.md). O aceite exige Docker/PostgreSQL/S3 e Playwright reais. Registre o resultado no relatório de validação antes do commit de documentação. Não commite `.env`, caches, resultados de teste ou o ZIP.

## Cinco commits

| Nº  | Mensagem                                                       | Conteúdo                                             |
| --- | -------------------------------------------------------------- | ---------------------------------------------------- |
| 1   | `feat(attachments): add attachment schema and access policy`   | Domínio, RBAC, migration e testes de banco           |
| 2   | `feat(storage): add private S3 adapter and local services`     | Adaptador, validação, configuração e serviços locais |
| 3   | `feat(attachments): add transactional ticket attachment API`   | Rotas, associação, limpeza, auditoria, testes e CI   |
| 4   | `feat(attachments): add attachment upload and download UI`     | Compositor, histórico, download, componentes e E2E   |
| 5   | `docs(attachments): document storage lifecycle and validation` | ADRs, contratos, roteiro e evidências                |

Os patches também separam as alterações compartilhadas de package.json entre infraestrutura e API. Isso evita um commit com scripts apontando para arquivos ainda inexistentes.

Depois de validar, prepare um commit de cada vez:

```powershell
# Defina novamente esta variável se abrir outro terminal:
$bloco6Destino = (Get-ChildItem -LiteralPath .. -Directory -Filter 'supporthub-bloco6-*' |
    Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName 'PREPARAR-COMMIT.ps1') } |
    Sort-Object LastWriteTime -Descending | Select-Object -First 1).FullName
if (-not $bloco6Destino) { throw 'A pasta extraída do Bloco 6 não foi encontrada ao lado do repositório.' }
Write-Host "Pacote: $bloco6Destino"
& (Join-Path $bloco6Destino 'PREPARAR-COMMIT.ps1') -Numero 1 -Repositorio (Get-Location).Path
```

O script usa sua própria pasta para localizar os patches; não depende de variáveis de sessões anteriores. Ele apenas seleciona o patch no índice, mostra o diff e imprime a mensagem sugerida. Revise antes de executar o `git commit -m` mostrado. Repita os números 2, 3, 4 e 5 após cada commit bem-sucedido.

```powershell
git status --short --branch
git diff --cached --check
git --no-pager diff --cached
git --no-pager log --oneline --graph --decorate -12
```

Ao final, o status deve estar limpo. `nothing to commit, working tree clean` em uma tentativa repetida significa que não há conteúdo novo; confira o log, não refaça o patch nem crie commit vazio. Nenhum push, merge ou deploy é realizado pelos scripts.
