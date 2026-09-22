# API — Conversa e atendimento

Todas as rotas usam sessão HttpOnly e Workspace ativo. Não aceitam Workspace, autor, sequência ou timestamps no corpo. O header opcional `x-workspace-id` apenas confirma que o contexto exibido coincide com a sessão; divergência retorna 409 `WORKSPACE_CHANGED`.

Os seis endpoints do Bloco 4 permanecem. `PATCH /tickets/:ticketId` continua exclusivo para assunto/tipo/canal/prioridade e rejeita status. Prioridade e responsável não podem ser removidos durante atendimento/espera. Fechados e legados escalados não aceitam classificação nem atribuição.

## Novas rotas

| Método e rota | Entrada | Resultado |
| --- | --- | --- |
| GET `/tickets/:ticketId/timeline` | `audience=INTERNAL` (padrão) ou `PUBLIC`; `limit=20` (1–100); `before=UUID` opcional | `{ items, pagination: { hasMore, before } }` |
| POST `/tickets/:ticketId/messages` | `kind`, `content`, `clientMessageId`; `contactId` opcional apenas em mensagem do cliente | 201 novo registro, 200 repetição idempotente |
| POST `/tickets/:ticketId/transitions` | `toStatus`, `expectedVersion`, `reason` quando necessário | Chamado atualizado |
| POST `/tickets/:ticketId/resolve` | `expectedVersion`, `summary`, `cause` (obrigatória em erro/incidente) | Chamado resolvido |
| POST `/tickets/:ticketId/close` | `expectedVersion` | Chamado fechado |
| POST `/tickets/:ticketId/reopen` | `expectedVersion`, `reason` | Chamado em triagem |

Corpos são estritos. UUID inválido, campos não reconhecidos e limites excedidos retornam 400. `expectedVersion` é inteiro não negativo. Motivos têm 3–1.000 caracteres, resumo 10–4.000 e conteúdo de mensagem 1–8.000, após aparar espaços nas extremidades.

## Mensagens

```json
{
  "kind": "CUSTOMER_MESSAGE",
  "content": "O cliente confirmou a reprodução do erro por telefone.",
  "clientMessageId": "1dfd6a0d-8774-4e44-87bb-5fca9c25d630",
  "contactId": null
}
```

Modalidades: `PUBLIC_REPLY`, `INTERNAL_NOTE`, `CUSTOMER_MESSAGE`. Contato informado deve estar ativo, pertencer ao mesmo Workspace/cliente e ser compatível com o empreendimento do chamado. Resposta pública/nota não aceitam `contactId`.

Resposta: `{ message, eventId, replayed }`. `message` contém ID, modalidade, conteúdo, data, `recordedBy: { id, name }` e `contact: { id, name } | null`. O registrador vem da sessão; contato não recebe identidade interna.

Uma chave identifica o envio no Workspace/chamado. Repetição pelo mesmo autor e mesmo conteúdo/modalidade/contato normalizados retorna a mensagem original. Outra combinação retorna 409 sem revelar a mensagem anterior. Autorização atual precede o replay; não há duplicação de data de primeira resposta nem de transição automática. O estado atual não impede recuperar um envio já confirmado.

Novo registro é permitido em NEW/TRIAGE/IN_PROGRESS/WAITING_CUSTOMER. RESOLVED admite somente nota. CLOSED/ESCALATED rejeitam registros novos. Mensagem do cliente em espera retoma para IN_PROGRESS quando os requisitos de atendimento estão válidos; gera mensagem e evento de estado vinculado na mesma transação.

## Timeline

A primeira consulta traz os registros mais recentes. A API ordena os itens de cada página do mais antigo para o mais novo. Para carregar anteriores, envie `pagination.before` da página recebida; `null` indica fim. Não use timestamp nem índice de array como cursor.

INTERNAL exige `tickets.read` e `tickets.notes.read`. Seus itens têm `id`, `type`, `sequence`, `occurredAt`, `recordedAt`, `actor`, `payload` e `message` opcional. `payload.schemaVersion=1`; origem LIVE, LEGACY_AUDIT ou LEGACY_BASELINE. Histórico legado preserva proveniência; não há escrita por GET.

PUBLIC exige autenticação e `tickets.read`. Só retorna eventos de resposta pública/mensagem do cliente, com DTO `{ id, occurredAt, message: { id, kind, content, createdAt, recordedByName, contactName } }`. Não retorna sequência, eventos administrativos, notas, snapshots, metadados da requisição nem contagens internas. O cursor é validado dentro desse mesmo conjunto elegível, antes da paginação.

## Permissões novas

| Permissão | ADMIN | MANAGER | SUPPORT | ANALYST |
| --- | --- | --- | --- | --- |
| tickets.notes.read | Sim | Sim | Sim | Sim |
| tickets.messages.create | Sim | Sim | Sim | Não |
| tickets.notes.create | Sim | Sim | Sim | Não |
| tickets.customer_messages.create | Sim | Sim | Sim | Não |
| tickets.transition | Sim | Sim | Sim | Não |
| tickets.resolve | Sim | Sim | Sim | Não |
| tickets.close | Sim | Sim | Sim | Não |
| tickets.reopen | Sim | Sim | Sim | Não |
| tickets.reopen_closed | Sim | Sim | Não | Não |
| tickets.recover_escalated | Sim | Sim | Não | Não |

Reabrir fechado também exige `tickets.reopen`. A matriz de destinos permitidos está no ADR-011. `transitions` não substitui os comandos explícitos de resolução/fechamento/reabertura.

## Resolução e datas

`cause`: PROCEDURE, CONFIGURATION, PRODUCT_DEFECT, EXTERNAL_DEPENDENCY, TRAINING ou UNDETERMINED. Resumo interno não cria resposta pública. Fechamento preserva a resolução; reabertura limpa os campos do ciclo atual, incrementa contador e preserva o evento da resolução anterior.

O chamado acrescenta `version`, `firstResponseAt`, `resolvedAt`, `closedAt`, `lastReopenedAt`, `reopenCount`, `resolutionSummary` e `resolutionCause`. Datas são serializadas como ISO UTC. `timelineSequence` é controle interno; não representa quantidade pública de mensagens.

## Erros estáveis

Envelope preservado: `{ "error": { "code": "...", "message": "...", "requestId": "..." } }`.

| HTTP | Código / situação |
| --- | --- |
| 400 | VALIDATION_ERROR; TIMELINE_CURSOR_INVALID |
| 401 | AUTHENTICATION_REQUIRED; SESSION_EXPIRED |
| 403 | FORBIDDEN — permissão insuficiente |
| 404 | TICKET_NOT_FOUND; CONTACT_NOT_FOUND; TICKET_ASSIGNEE_NOT_FOUND; recurso fora do Workspace |
| 409 | TICKET_STATE_CONFLICT — ação incompatível com o estado |
| 409 | TICKET_CLOSED — interação/edição em fechado |
| 409 | TICKET_VERSION_CONFLICT — versão esperada desatualizada |
| 409 | TICKET_REQUIREMENTS_MISSING — prioridade/responsável ausentes |
| 409 | TICKET_RESOLUTION_INCOMPLETE — causa obrigatória ausente |
| 409 | TICKET_ESCALATION_UNAVAILABLE — tentativa de nova escalada |
| 409 | MESSAGE_ID_CONFLICT — mesma chave, outro payload/ator |
| 409 | WORKSPACE_CHANGED; conflitos de contato/cliente/empreendimento |

Não há GET por ID de mensagem fora da timeline nem endpoints para editar/apagar mensagens/eventos.
