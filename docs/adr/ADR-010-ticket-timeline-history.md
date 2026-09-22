# ADR-010 — Timeline operacional e importação do histórico

Status: aceito para o Bloco 5.

## Contexto

O Bloco 4 possui chamados e auditorias de criação/classificação/prioridade/responsável. A conversa exige ordenação consistente, separação entre dados internos e públicos e preservação das evidências existentes.

## Decisão

1. Separar `TicketMessage`, `TicketEvent` e `AuditLog`. Eventos de mensagem referenciam a mensagem uma única vez, por FK composta de Workspace/chamado/mensagem.
2. Ordenar eventos por sequência monotônica alocada sob bloqueio da linha do chamado. Timestamp não resolve empates de ordenação.
3. Validar snapshots pequenos de antes/depois e registrar o nome do ator na gravação. Sem rotas de edição/remoção de mensagens/eventos.
4. Filtrar audiência no banco antes de validar cursor, buscar página ou calcular `hasMore`. DTO público exclui eventos internos, sequência, snapshots, IP, contagens internas e IDs administrativos.
5. `before` é UUID de evento elegível no mesmo Workspace/chamado/audiência. Busca decrescente limitada, resposta crescente. Páginas anteriores usam comparação estrita de sequência.
6. Importar somente as quatro ações conhecidas, com snapshots válidos e Workspace correto. Ordenar por data original e ID. `sourceAuditLogId` é único; nomes de atores importados são rótulos atuais na importação.
7. Acrescentar `TICKET_HISTORY_INITIALIZED` a cada legado, mesmo com auditoria aparentemente completa. Esse retrato explicita a fronteira entre evidências antigas e timeline transacional, com quantidades importadas/ignoradas e indicação de criação recuperada.
8. Executar importação e DDL na mesma transação da migration, com API parada. Não inicializar histórico em GET nem introduzir passo manual separado.

## Consequências

UUIDs não são autorização: FKs compostas protegem novas relações e consultas são limitadas por Workspace. Restrições únicas impedem duplicação por mensagem, sequência e proveniência de auditoria. A operação normal preserva registros; limpeza de fixtures pelo banco continua possível, respeitando FKs. Retenção/anonimização futura exige procedimento próprio.

A migração tem custo proporcional ao histórico e deve ocorrer em janela de manutenção. Uma segunda execução de `migrate deploy` não reimporta dados, pois o Prisma registra a migration concluída. Não execute manualmente o SQL duas vezes.

Datas novas usam `timestamptz(3)`. Auditorias antigas usam timestamp sem fuso, convencionalmente UTC pelo Prisma; a importação converte explicitamente. Instalações que gravaram auditorias antigas por SQL fora dessa convenção precisam revisar esses dados antes da migração.
