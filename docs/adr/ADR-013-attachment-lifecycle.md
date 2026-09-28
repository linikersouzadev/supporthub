# ADR-013 — Pendências, associação e limpeza de anexos

Status: implementado.
Data: 2026-09-24.

## Decisão

Um arquivo nasce vinculado a Workspace, ticket, autor e modalidade pretendida. Não integra o histórico até que uma nova `TicketMessage` seja confirmada. Não se acrescenta arquivo a uma mensagem antiga nem se remove evidência confirmada pela API normal.

| Estado    | Significado                                        | Pode associar?                          |
| --------- | -------------------------------------------------- | --------------------------------------- |
| UPLOADING | Reserva de dez minutos; corpo ainda não confirmado | Não                                     |
| READY     | Bytes e metadados válidos; vence em 24h            | Sim, pelo mesmo autor/modalidade/ticket |
| ATTACHED  | Evidência de mensagem imutável                     | Já associado                            |
| FAILED    | Upload interrompido ou compensado                  | Não                                     |
| CANCELED  | Cancelamento solicitado pelo próprio autor         | Não                                     |
| EXPIRED   | Reserva/pendência vencida                          | Não                                     |

Chave de upload é UUID única por Workspace/ticket. Replay exige mesmo autor, modalidade, nome, tamanho, tipo e SHA-256; não regrava o objeto. Enquanto em processamento retorna conflito retentável. Pendências terminais requerem nova chave. Um sucesso já confirmado pode ser recuperado mesmo com o ticket fechado, após verificar acesso atual.

Upload não muda versão, sequência nem primeira resposta. A criação da mensagem associa até cinco arquivos, soma até 25 MiB e escreve mensagem, evento, versão e auditorias na mesma transação. Os IDs fazem parte da identidade lógica da mensagem como conjunto ordenado. Replay é resolvido antes de exigir READY, pois os anexos originais já estarão ATTACHED.

## Consistência entre banco e storage

1. Transação curta trava o ticket, verifica sessão/permissões/estado e quota, cria reserva com chave aleatória.
2. Recebimento, validação e PUT ocorrem fora da transação.
3. Nova transação revalida sessão, Workspace, membership, estado e prazo; marca READY e audita.
4. A confirmação da mensagem usa o mesmo lock do ticket do Bloco 5. Cancelamento e limpeza respeitam essa ordem. Arquivos são processados em ordem de ID.

Falha depois do PUT deixa a reserva rastreável. Compensação tenta apagar o objeto, mas não apaga nada que tenha alcançado READY/ATTACHED. Para um PUT tardio, a rotina preserva uma nova tentativa de limpeza após o prazo da reserva, mesmo se a exclusão imediata tiver sucesso. Não se mantém transação Prisma aberta durante uma chamada S3.

A limpeza seleciona no máximo cem candidatos, revalida sob lock e muda para estado terminal antes da exclusão física. O tombstone `objectDeletedAt` só é marcado após a exclusão. Uma queda entre DELETE e banco apenas provoca outra exclusão idempotente. Bucket e chave gerada são conferidos antes de apagar. Confirmados não são candidatos e não podem voltar a pendentes.

O comando inicia em dry-run. `--execute` executa o lote; repetir enquanto houver candidatos. Falhas mantêm o registro elegível e causam código de saída diferente de zero. Não há agendador automático nem política de remoção de evidências históricas neste bloco.

## Visibilidade e limites

A mensagem determina a visibilidade. PUBLIC filtra notas internas antes de paginar e também rejeita um cursor de nota interna. Uploads pendentes nunca entram na timeline, listagem ou download.

Todos os papéis que leem tickets podem consultar e baixar anexos autorizados. ADMIN/MANAGER/SUPPORT podem enviar e cancelar as próprias pendências. ANALYST não publica nem cancela. São exigidas também as permissões da modalidade. RESOLVED admite novas notas; CLOSED/ESCALATED não admitem novos uploads. Downloads históricos continuam permitidos.

As constraints SQL garantem o mesmo Workspace/ticket da mensagem, associação coerente com o estado e metadados completos em READY/ATTACHED. A API centraliza os demais controles de negócio. Alteração manual privilegiada do banco não faz parte do fluxo de usuário.
