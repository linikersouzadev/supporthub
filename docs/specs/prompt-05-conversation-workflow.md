# Bloco 5 — Conversa, timeline e estados

Implementado sobre o Bloco 4 corrigido, seguindo o Documento Mestre de Produto e Engenharia v0.1 e o prompt consolidado do Bloco 5. Mantém monólito modular, TypeScript strict, PostgreSQL, Prisma 7, sessões opacas, autorização por Workspace e os endpoints existentes de chamados.

## Capacidade entregue

`TicketMessage` armazena conteúdo e autoria do registro. `TicketEvent` mantém a timeline operacional com sequência por chamado e referência única à mensagem. `AuditLog` mantém o registro administrativo com contexto da requisição. Conteúdo de mensagens não é duplicado nos eventos nem na auditoria.

| Modalidade         | Visibilidade           | Autor apresentado                          |
| ------------------ | ---------------------- | ------------------------------------------ |
| `PUBLIC_REPLY`     | Conversa com o cliente | Usuário que registrou a resposta           |
| `INTERNAL_NOTE`    | Equipe interna         | Usuário que registrou a nota               |
| `CUSTOMER_MESSAGE` | Conversa com o cliente | Contato opcional, mais usuário registrador |

Texto simples, aparado, entre 1 e 8.000 caracteres. Não há renderização de HTML, edição, remoção ou alteração posterior de modalidade via HTTP. Cada envio lógico exige `clientMessageId` UUID. Mesma chave, mesmo autor e mesmo payload normalizado retornam a mensagem existente; divergências geram 409. Autorização atual é revalidada antes do replay.

As modalidades públicas são registros operacionais. Não há integração de envio, recibo de entrega, portal externo nem autenticação de cliente externo.

## Ciclo

Os sete estados existentes são preservados: `NEW`, `TRIAGE`, `IN_PROGRESS`, `WAITING_CUSTOMER`, `ESCALATED`, `RESOLVED`, `CLOSED`. A reabertura não cria um oitavo estado. A matriz está no ADR-011.

- Entrar em atendimento exige prioridade e responsável ativo com papel operacional.
- Aguardar/retomar manualmente, reabrir e recuperar legado escalado exigem motivo.
- Somente mensagem recebida do cliente retoma automaticamente um chamado em espera, com evento vinculado na mesma transação.
- Resolução exige resumo interno de 10 a 4.000 caracteres; erro/incidente exigem causa.
- Resolvidos admitem notas e ajustes auditados de classificação/atribuição. Novas mensagens públicas ou recebidas exigem reabertura.
- Fechados e legados escalados bloqueiam edição e novas interações. Administrador/gestor pode reabrir um fechado ou recuperar um legado escalado.
- `firstResponseAt` registra uma única vez a primeira resposta pública; não muda com notas, mensagens do cliente ou reaberturas.
- Reabrir limpa a resolução atual e o fechamento, incrementa `reopenCount`, grava `lastReopenedAt` e preserva os eventos anteriores.

## Consistência e migração

Todos os escritores de um chamado existente utilizam `SELECT ... FOR UPDATE` limitado a Workspace e ID. O comando efetivo incrementa `version` uma vez; pode produzir mais de um evento. Criação começa com versão 0 e evento inicial. Classificação/atribuição sem alteração não gera evento, auditoria ou incremento.

A migration `20260916170000_add_ticket_conversation_workflow` adiciona tabelas/campos e importa auditorias válidas com proveniência e data original. Cada legado recebe um retrato explícito do estado conhecido na migração. Lacunas não viram fatos inventados. As quatro migrations anteriores permanecem intactas.

Datas novas usam `timestamptz(3)` e ISO UTC. O histórico anterior, persistido pelo Prisma em timestamp UTC, é convertido com `AT TIME ZONE 'UTC'`. O nome do autor importado é identificado como consultado na importação.

## Interface e limites

Detalhe com descrição original, timeline cronológica, paginação de registros anteriores, composer, contexto do cliente e ações de atendimento. Nota interna é o modo inicial. Carregamento, erro, nova tentativa, envio pendente e perfil somente leitura são explícitos.

Conflitos não reenviam transições automaticamente. Campos são preservados após falha; envio confirmado não apaga texto novo digitado enquanto a requisição anterior estava pendente. Troca de Workspace cancela consultas, remove cache anterior e desmonta formulários. A troca e o logout são bloqueados durante mutações pendentes.

Anexos/armazenamento, problemas técnicos N:N, conhecimento, treinamentos, SLA, dashboard, notificações e integrações externas permanecem nas etapas posteriores. O Bloco 5 não recria o histórico Git publicado.
