# API de anexos — Bloco 6

Todas as rotas exigem sessão, Workspace ativo e RBAC. `x-workspace-id` é uma expectativa de contexto, nunca autorização. Upload exige `Origin` exatamente igual a `WEB_ORIGIN`. Erros mantêm `{ error: { code, message, requestId } }`.

| Operação                                                                           | Contrato                                                  |
| ---------------------------------------------------------------------------------- | --------------------------------------------------------- |
| `POST /tickets/:ticketId/attachments?kind=INTERNAL_NOTE&clientUploadId=<uuid>`     | multipart com somente `file`; 201 READY, 200 replay       |
| `GET /tickets/:ticketId/attachments?audience=INTERNAL&limit=20&before=<uuid>`      | Metadados confirmados; paginação por data/ID, máximo cem  |
| `POST /tickets/:ticketId/attachments/:attachmentId/download-url?audience=INTERNAL` | URL GET privada, validade 60s; sem corpo                  |
| `DELETE /tickets/:ticketId/attachments/:attachmentId`                              | 204 para cancelar pendência própria; idempotente          |
| `POST /tickets/:ticketId/messages`                                                 | Contrato anterior acrescido de `attachmentIds?: string[]` |

Upload responde `{ attachment: { id, name, mimeType, size, attachedAt, kind, state, expiresAt }, replayed }`. `state` pode ser ATTACHED em replay de sucesso anterior. Nenhuma chave/bucket/URL é incluída. `expiresAt` é null para evidência já confirmada.

Listagem responde `{ items, pagination: { hasMore, before } }`. Cada item tem ID, nome, MIME validado, bytes, data de associação, modalidade e messageId. Timeline e retorno de mensagem incluem `attachments` com ID, nome, tipo, bytes e data. A listagem ordena recentes primeiro; a timeline mantém sua sequência original.

Exemplo de nova mensagem (IDs meramente ilustrativos; usar UUIDs reais retornados pelo upload):

```json
{
  "kind": "INTERNAL_NOTE",
  "content": "Evidência do erro durante o atendimento.",
  "clientMessageId": "a1d4c92f-50ed-42f6-9cf4-4b5724f9f962",
  "attachmentIds": ["b3a690e4-5e21-44ed-90e4-0c5c65db8290"]
}
```

Ausência de IDs mantém o comportamento do Bloco 5. Duplicatas, IDs de outro autor/contexto/modalidade e pendências vencidas são rejeitados. Uma falha de envio conserva os READY até retry, cancelamento ou expiração. Alterar o texto, modalidade, contato ou conjunto de IDs exige nova chave lógica de mensagem.

## Formatos e tetos

| Extensão  | MIME detectado/aceito   |
| --------- | ----------------------- |
| png       | image/png               |
| jpg, jpeg | image/jpeg              |
| webp      | image/webp              |
| pdf       | application/pdf         |
| txt, log  | text/plain, bytes UTF-8 |

MIME vazio ou `application/octet-stream` é aceito somente quando bytes/extensão reconhecem o formato. Texto rejeita UTF-8 inválido, NUL e controles binários; imagem/PDF exigem assinaturas mínimas. Essa validação não executa antivírus nem garante integridade completa do documento.

Até 10 MiB por arquivo, cinco arquivos e 25 MiB por mensagem, dez pendências ativas por autor/Workspace/ticket. Até vinte tentativas por cinco minutos por autor/Workspace/processo. Arquivos vazios e nomes com separadores/controles são rejeitados. Seleção no navegador não substitui a validação do servidor.

## Erros e auditoria

- 400: UUID/query/multipart/nome inválido ou partes extras.
- 401/403: sessão inválida ou operação não autorizada. O contrato de Workspace do Bloco 5 também pode negar contexto com 409 `WORKSPACE_REQUIRED`/`WORKSPACE_CHANGED`.
- 404: ticket/anexo indisponível para o contexto, incluindo arquivo interno na projeção PUBLIC.
- 409: estado, autor/modalidade, expiração, limite de pendências ou conflito de idempotência. `UPLOAD_IN_PROGRESS` admite retry com a mesma chave; FAILED/CANCELED/EXPIRED requerem nova chave.
- 413: bytes acima do limite; 415: formato ou MIME incompatível; 429: tentativas/concorrência, com Retry-After.
- 503: storage indisponível ou objeto ausente. Não expõe mensagens do provedor.

Auditorias: ATTACHMENT_UPLOADED, ATTACHMENT_ATTACHED, ATTACHMENT_CANCELED, ATTACHMENT_EXPIRED e ATTACHMENT_DOWNLOAD_URL_ISSUED. Não armazenam o conteúdo ou a URL assinada. Upload/cancelamento não criam eventos independentes na timeline.

`/health` continua liveness. `/ready` verifica banco e bucket quando anexos estão habilitados. Falha de storage deixa a readiness em 503; não disfarça o problema como sucesso. `ATTACHMENTS_ENABLED=false` é desativação explícita da dependência, sem fallback para arquivos locais públicos.
