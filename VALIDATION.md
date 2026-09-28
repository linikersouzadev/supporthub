# Bloco 6 — Evidências de validação

Data: 2026-09-24. Base: código do `supporthub(1).zip` enviado pelo usuário, com Bloco 5 e suas correções. O usuário confirmou o Bloco 5 testado e commitado; seu Git atual não veio no ZIP.

**Implementação entregue; aceite completo pendente do gate no PostgreSQL/S3/navegador reais.** Não há resultado remoto de CI alegado.

## Executado nesta entrega

| Verificação             | Resultado e alcance                                                                                                                     |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Prisma Client 7.10.0    | Gerado para o schema com Attachment                                                                                                     |
| TypeScript              | API, web, db e builds dos pacotes passaram                                                                                              |
| ESLint                  | Passou nas fontes TS/TSX                                                                                                                |
| Build                   | Pacotes, API e Vite passaram; web com 103 módulos                                                                                       |
| Domínio                 | 12 testes passaram, incluindo RBAC e limites                                                                                            |
| Interface               | 19 testes passaram, incluindo fila de dois uploads, retry, rascunho, download sob demanda, abandono e bloqueio de Workspace/logout      |
| Módulo de anexos da API | 22 testes passaram com PGlite/protocolo PostgreSQL e storage controlado; não equivalem ao provedor real                                 |
| Assinatura S3           | Vetor oficial SigV4, URL/TTL/disposição/encoding e transporte controlado passaram, incluídos nos 22 testes acima                        |
| Migrações com dados     | Os dois testes de migration passaram diretamente no PGlite, com SQL real: histórico do Bloco 4→5 e preservação do Bloco 5→6/constraints |
| Banco vazio             | Os seis arquivos SQL de migration foram aplicados no PGlite descartável                                                                 |
| Secret scan             | Passou; nenhum segredo local incluído no pacote                                                                                         |
| Playwright              | Sete cenários reconhecidos em três arquivos, incluindo os dois novos fluxos de anexos; **somente descoberta**                           |

Os comandos locais executaram os binários de TypeScript/ESLint/Vite/Vitest disponíveis no cache com as versões do projeto. O lockfile não foi alterado e não houve atualização geral de dependências. Não é alegada uma nova instalação remota completa a partir do registro.

## Limitações verificadas

Não há Docker, PostgreSQL nativo nem Chromium neste ambiente. A imagem Garage v2.3.0 e o provisionamento foram conferidos na documentação oficial, mas seu pull/boot e compatibilidade real ainda precisam do gate Docker. `s3-storage.integration.test.ts` ficou skipped na exploração local por falta de TEST_S3. O gate `verify:block6` torna essa configuração obrigatória e falha em sua ausência.

A tentativa de executar toda a suíte da API no protocolo PGlite terminou com 51 testes aprovados, dois de conversa não aprovados e um de S3 skipped (antes dos dois últimos cenários específicos de anexos). Os erros surgiram após falha SQL proposital do teste legado de auditoria, com perda de sincronização do adaptador; o mesmo problema de rollback e consulta subsequente foi reproduzido na cópia de referência do Bloco 5. A verificação direta das migrations passou sem esse adaptador. **Isso não aprova a suíte completa**, não substitui PostgreSQL 17 e não justifica remover os testes existentes. Seus testes de rollback/foreign keys permanecem intactos.

A execução local dos cenários concorrentes usou uma conexão serializada para o protocolo embarcado. Não prova disputa entre conexões PostgreSQL independentes. O teste entregue usa o pool normal no PostgreSQL real e conserva as asserções de quota, cancelamento, associação e preservação do histórico.

Não foram executados: `prisma migrate deploy` em PostgreSQL nativo, pull/boot do Garage, integração com S3 real, sete E2E em Chromium, auditoria remota de dependências e workflow GitHub Actions. Os testes escritos não são apresentados como execução bem-sucedida desses gates.

## Gate de aceite

Siga [block-06-validation.md](docs/implementation/block-06-validation.md), incluindo criação de `supporthub_test` e serviço `storage-test`. Execute:

```powershell
pnpm verify:block6 --e2e
if ($LASTEXITCODE -ne 0) { throw 'A validação falhou. Envie a primeira falha completa.' }
pnpm security:audit
if ($LASTEXITCODE -ne 0) { throw 'A auditoria de dependências precisa de revisão.' }
```

Nesse comando, as integrações de anexos são obrigatórias e o Playwright usa builds novos. Registre abaixo somente resultados observados, com data, commit local e ambiente. Não aceite testes de integração skipped como aprovação. Depois, execute o fluxo manual e aplique a migration no banco de desenvolvimento conforme o roteiro.

## Resultado no ambiente do usuário

A preencher após execução real.

O registro anterior foi preservado em [block-05-validation-record.md](docs/implementation/block-05-validation-record.md). Aplicação e commits do bloco atual: [block-06-delivery.md](docs/implementation/block-06-delivery.md).
