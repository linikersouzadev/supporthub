# ADR-011 — Estados, resolução e concorrência do chamado

Status: aceito para o Bloco 5.

## Matriz adotada

“Operação” representa administrador, gestor e suporte. Analista mantém leitura e consulta de notas internas.

| Origem           | Destino          | Comando / perfil                    | Requisitos adicionais                                  |
| ---------------- | ---------------- | ----------------------------------- | ------------------------------------------------------ |
| NEW              | TRIAGE           | Transição / operação                | —                                                      |
| TRIAGE           | IN_PROGRESS      | Transição / operação                | Prioridade e responsável operacional ativo             |
| IN_PROGRESS      | WAITING_CUSTOMER | Transição / operação                | Motivo                                                 |
| WAITING_CUSTOMER | IN_PROGRESS      | Transição / operação                | Motivo e requisitos de atendimento válidos             |
| WAITING_CUSTOMER | IN_PROGRESS      | Mensagem do cliente                 | Registro autorizado; requisitos de atendimento válidos |
| IN_PROGRESS      | RESOLVED         | Resolver / operação                 | Resumo; causa em erro/incidente                        |
| RESOLVED         | CLOSED           | Fechar / operação                   | Ação explícita                                         |
| RESOLVED         | TRIAGE           | Reabrir / operação                  | Motivo                                                 |
| CLOSED           | TRIAGE           | Reabrir / administrador ou gestor   | Motivo                                                 |
| ESCALATED        | TRIAGE           | Recuperar / administrador ou gestor | Motivo                                                 |

Não há entrada nova em ESCALATED antes do domínio de problemas técnicos, transição arbitrária pelo PATCH nem alteração de status por resposta pública/nota.

## Concorrência

Bloquear a linha do chamado por Workspace/ID antes de ler/alterar estado. Comandos de estado recebem `expectedVersion`; conflito é 409 e exige revisão. Criação usa versão 0; cada comando efetivo seguinte incrementa uma vez. Classificação e prioridade no mesmo PATCH podem gerar dois eventos com um incremento. No-op não incrementa.

Mensagens usam `clientMessageId`, sem versão no contrato. Mesmo autor e payload aparado retornam o resultado original, mesmo após fechamento. Autorização precede replay; efeitos de estado não se repetem. Chave com payload/ator diferente retorna conflito genérico.

Estado, ciclo, mensagem, sequência, evento e auditoria pertencem à mesma transação. Todos os escritores existentes de chamado usam o mesmo bloqueio, com consultas sequenciais dentro das transações.

## Resolução e contexto

Resumo interno de 10 a 4.000 caracteres. Causas: procedimento, configuração, defeito do produto, dependência externa, treinamento e não determinada; a interface orienta explicar esta última no resumo.

Reabertura limpa resolução/fechamento atuais, registra contador/data e preserva resolução histórica nos eventos e `firstResponseAt`. RESOLVED admite notas e ajustes auditados; CLOSED bloqueia novas interações/edição até reabertura autorizada.

Consultas de chamados incluem Workspace na chave. Trocas cancelam leituras, removem cache anterior e desmontam formulários. Chamadas de chamados enviam `x-workspace-id` com o contexto exibido; a API compara com a sessão. O header não concede acesso nem muda a sessão e detecta uma aba desatualizada após troca em outra aba.
