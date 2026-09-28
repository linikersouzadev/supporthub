# PROMPT 06 — SupportHub: anexos e armazenamento privado

**Revisão:** 23/09/2026.

**Objetivo ao executar este prompt:** implementar o Bloco 6 sobre a versão atual e validada do Bloco 5, entregando anexos integrados à conversa do chamado, armazenamento privado compatível com S3, autorização, testes, documentação e commits organizados.

**Base de produto:** `SupportHub_Documento_Mestre_Produto_Engenharia_v0.1.docx`.

**Base de código:** checkout atual que contém o Bloco 5 e suas correções já testadas e commitadas pelo responsável pelo projeto. A branch conhecida é `feat/ticket-conversation-workflow`; confirme o estado efetivo antes de trabalhar. Arquivos e pacotes anteriores são referências históricas, não substituem essa base.

**Resultado esperado:** abrir um chamado existente → escolher a modalidade da mensagem → anexar arquivos → registrar a mensagem → encontrar os anexos no histórico após recarregar → baixar somente os arquivos autorizados.

Este arquivo especifica a próxima implementação. A elaboração do prompt não constitui implementação nem validação do Bloco 6.

---

## 1. Ponto de partida e continuidade

Atue como engenheiro responsável pela continuidade do SupportHub. Leia o repositório, preserve a arquitetura existente e implemente esta etapa por incrementos verificáveis.

Os Blocos 1 a 5 já abrangem fundação, identidade, sessões, Workspace, RBAC, auditoria, clientes, empreendimentos, contatos, chamados, conversa, timeline e máquina de estados. O responsável confirmou que o Bloco 5 foi testado e commitado. Considere essa confirmação como o estágio atual; não reabra problemas antigos apenas porque aparecem em logs anteriores.

Antes de editar:

1. Leia os `AGENTS.md` aplicáveis, o Documento Mestre, os scripts reais e a documentação dos Blocos 4 e 5.
2. Confira `git status --short --branch`, `git branch --show-current` e `git log --oneline --decorate -12`. Identifique o commit de partida e as correções posteriores do Bloco 5.
3. Preserve alterações locais e arquivos de ambiente. Não faça reset, limpeza de diretório, exclusão de volumes, reescrita de commits ou atualização geral de dependências.
4. Crie `feat/ticket-attachments` a partir da base verificada do Bloco 5. Utilize `master` somente se o histórico confirmar que essa implementação e suas correções já foram integradas nela.
5. Registre a base real utilizada. Não invente hashes, resultados de testes, merges ou execução de CI.

Se o checkout necessário estiver ausente, use as referências disponíveis para preparar o trabalho e solicite apenas a base que falta. Não reconstrua o projeto inteiro a partir de um snapshot antigo.

## 2. Arquitetura e arquivos a conhecer

Mantenha o monólito modular em monorepo:

- `apps/api`: Fastify, Zod, autenticação por sessão, guards, serviços e auditoria;
- `apps/web`: React, Vite, React Router e TanStack Query;
- `packages/db`: PostgreSQL, Prisma, migrations e cliente compartilhado;
- `packages/domain`: regras e permissões independentes de HTTP e React;
- `packages/ui`, `packages/config` e `docs`.

Preserve TypeScript estrito, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, pnpm, Turbo e o lockfile. O código de referência utiliza Prisma 7 com `@prisma/adapter-pg`, `prisma.config.ts` e cliente gerado em `packages/db/src/generated/prisma`. Confirme a configuração presente; não a substitua por exemplos de outra versão.

Leia especialmente:

- schema, migrations e helpers de banco de teste em `packages/db`;
- `packages/domain/src/rbac.ts`, seus testes e `ticket-workflow.ts`;
- `apps/api/src/modules/tickets/`, incluindo `conversation.service.ts`, `conversation.schemas.ts`, `ticket-history.ts`, `ticket-event.schema.ts` e os testes;
- contexto de sessão, guards, validação de origem, rate limiting, `AppError` e `build-app.ts`;
- `TicketConversation.tsx`, `TicketWorkflow.tsx`, `TicketDetailPage.tsx`, APIs de conversa e `shared/api/http.ts`;
- proteção de troca de Workspace, invalidação de cache e tratamento de mutações pendentes;
- `docs/api/ticket-conversation.md`, ADRs 010/011, documentação de implementação, README, VALIDATION, Playwright e CI.

Organize anexos em um módulo de domínio identificável, com um adaptador de storage separado. A aplicação deve depender de operações necessárias, como gravar, consultar metadados do objeto, assinar download e apagar pendências. Não crie um framework de plugins ou uma abstração genérica para provedores hipotéticos. SDK, chaves e configuração de storage pertencem ao servidor.

## 3. Rastreabilidade e fronteira deste bloco

| Documento Mestre | Aplicação nesta etapa |
| --- | --- |
| 5 e 5.1 — papéis e autorização | Workspace da sessão, RBAC no servidor e proteção de notas internas |
| 7.3 e 7.4 — chamado e interações | Anexos associados ao chamado e à mensagem, com visibilidade consistente |
| 9.2, 10.2 e 11 — atendimento e interface | Arquivos no compositor e no histórico, interação acessível |
| 12 e 12.2 — dados e integridade | Entidade Attachment; banco guarda metadados e referência, não binário |
| 13 — arquitetura | Object storage compatível com S3, dentro do monólito modular |
| 14.1 e 14.2 — API | Recurso de anexos do ticket, contratos tipados, validação e idempotência |
| 15.1 a 15.3 — segurança e privacidade | MIME, extensão, tamanho, storage privado, URLs temporárias e auditoria |
| 16 a 18 — operação e qualidade | Falhas observáveis, testes reais, isolamento de ambientes e CI |
| 20.1 — ordem de implementação | Anexos depois da conversa; problemas técnicos vêm no bloco seguinte |
| 21 — conclusão | Fluxo funcional, evidências, documentação e revisão |

O documento não fixa tipos aceitos, tamanhos, prazo de pendências, nomes de permissões nem protocolo de upload. As escolhas abaixo são **decisões deste prompt para o Bloco 6**, a registrar em ADR. Não as atribua literalmente ao Documento Mestre.

Implemente:

- upload de arquivo para um chamado existente;
- associação definitiva a uma nova resposta, nota interna ou mensagem do cliente registrada manualmente;
- exibição dos anexos na mensagem e listagem paginada de arquivos do chamado;
- download privado, autorizado e temporário;
- cancelamento e limpeza de uploads não utilizados;
- limites, validação, auditoria, testes e operação local/CI.

Permanecem para outras etapas: problemas técnicos e vínculo N:N, base de conhecimento, treinamentos, SLA, notificações, integrações de e-mail/WhatsApp, portal externo, OCR/RAG e dashboard. Não implemente editor de imagens, visualizador de documentos, versionamento de arquivos, anexos em artigos ou exclusão administrativa de evidências publicadas.

## 4. Regras de negócio e compatibilidade com a conversa

### 4.1 Vínculo e visibilidade

Todo anexo pertence a um Workspace e a um ticket desde a reserva do upload. Enquanto pendente, pertence também ao usuário que o enviou. Somente passa a integrar o histórico quando uma nova `TicketMessage` é confirmada.

Neste bloco, arquivos são publicados junto de uma mensagem. Não adicione arquivos a mensagens antigas e imutáveis. Não crie um segundo fluxo de anexos avulsos com regras diferentes.

| Modalidade da mensagem | Visibilidade do anexo confirmado |
| --- | --- |
| `PUBLIC_REPLY` | Mesma audiência pública da resposta |
| `CUSTOMER_MESSAGE` | Mesma audiência pública do registro do cliente |
| `INTERNAL_NOTE` | Interna, condicionada também à permissão de ler notas |

O servidor deriva a visibilidade da mensagem. Não aceite `isPublic`, Workspace, autor, chave do objeto ou bucket enviados pelo cliente como autoridade.

“Público” continua significando a audiência da conversa. Os endpoints continuam autenticados e o bucket permanece privado. O arquivo não é entregue automaticamente ao cliente por nenhum canal externo.

O upload registra a modalidade pretendida. Na confirmação, ela deve coincidir com a modalidade da mensagem. Na interface, a troca de modalidade com arquivos selecionados deve exigir a remoção/cancelamento desses arquivos antes da mudança. Isso evita publicar, por engano, um arquivo preparado para nota interna.

### 4.2 Regras do Bloco 5 preservadas

1. O conteúdo textual continua obrigatório, com 1–8.000 caracteres após trim. Arquivos não substituem o texto neste bloco.
2. `NEW`, `TRIAGE`, `IN_PROGRESS` e `WAITING_CUSTOMER` permitem uploads para as três modalidades, respeitadas suas permissões.
3. `RESOLVED` admite somente upload destinado a nota interna. `CLOSED` e o legado `ESCALATED` não admitem uploads nem mensagens novos.
4. Revalide essas regras antes de receber o arquivo, ao concluir o upload e ao confirmar a mensagem. Uma mudança concorrente de estado pode impedir a confirmação.
5. Anexos confirmados continuam disponíveis para leitura autorizada após resolução ou fechamento. O estado fechado não elimina evidências.
6. Cancelar uma pendência própria continua permitido mesmo se o chamado fechar. Isso não altera seu histórico.
7. Upload, cancelamento e download não alteram status, `firstResponseAt`, versão ou sequência da timeline.
8. A primeira resposta e a retomada automática por `CUSTOMER_MESSAGE` continuam sendo efeitos da confirmação da mensagem, conforme o Bloco 5.
9. A mensagem com seus anexos produz uma entrada de mensagem no histórico. Não duplique essa interação com um evento visual adicional para cada arquivo.
10. Preserve os conflitos de versão, a atualização de estado da interface e as correções de sincronização já incorporadas ao Bloco 5.

## 5. Permissões e isolamento

Acrescente permissões centralizadas, usando a convenção existente:

| Permissão | ADMIN | MANAGER | SUPPORT | ANALYST |
| --- | --- | --- | --- | --- |
| `tickets.attachments.read` | Sim | Sim | Sim | Sim |
| `tickets.attachments.create` | Sim | Sim | Sim | Não |
| `tickets.attachments.download` | Sim | Sim | Sim | Sim |
| `tickets.attachments.delete_pending` | Sim | Sim | Sim | Não |

Essas permissões se combinam com as existentes:

- toda operação exige acesso ao ticket no Workspace ativo;
- upload e confirmação exigem também `tickets.messages.create`, `tickets.notes.create` ou `tickets.customer_messages.create`, conforme a modalidade;
- metadados e download de nota interna exigem `tickets.notes.read`;
- cancelamento é restrito ao próprio autor da pendência; não crie uma exceção implícita para administradores;
- consulta/listagem não expõe pendências de outros usuários; neste contrato, a lista do ticket contém somente anexos confirmados;
- autorização e membership atuais são verificadas antes de retornos idempotentes e emissão de URLs;
- `x-workspace-id`, quando usado, confirma o contexto exibido; não seleciona um Workspace diferente daquele da sessão.

Valide Workspace, ticket e mensagem em todos os caminhos, inclusive cancelamento, replay, paginação e assinatura de download. UUID conhecido não concede acesso. Use a convenção atual de 404 para recursos ausentes ou fora do escopo, sem revelar sua localização.

A projeção `PUBLIC` da timeline e a listagem pública não podem conter arquivos de notas, seus nomes, tamanhos, IDs, URLs ou contagens. Aplique o filtro antes da paginação e valide o cursor dentro do conjunto elegível.

## 6. Modelo de dados e migration

Crie `Attachment` com, no mínimo:

- identificador, `workspaceId`, `ticketId` e `messageId` inicialmente nulo;
- usuário registrador e `clientUploadId` UUID;
- modalidade pretendida do upload;
- nome para exibição, MIME declarado e MIME validado, tamanho real em bytes e SHA-256 calculado pelo servidor;
- referência ao objeto privado, sem URL assinada persistida;
- estado do upload e datas UTC de criação, conclusão, associação e expiração;
- campos necessários para controlar upload em andamento e limpeza retentável.

Adote um ciclo explícito, equivalente a:

```text
UPLOADING → READY → ATTACHED
UPLOADING → FAILED / CANCELED / EXPIRED
READY → CANCELED / EXPIRED
```

`READY` significa upload completo e validado, ainda não publicado. Não significa que o arquivo passou por antivírus. Somente `ATTACHED` pode ser listado no histórico e receber URL de download.

Use constraints, índices e relações compostas para impedir anexar um arquivo ao ticket ou à mensagem de outro Workspace. Inclua, quando necessário, unicidade em `(workspaceId, ticketId, id)` na mensagem e uma referência composta correspondente no anexo. Garanta equivalência entre associação definitiva e estado `ATTACHED`.

Defina unicidade de `clientUploadId` no Workspace/ticket. A mesma chave não pode ser apropriada por outro ator. Um anexo pertence a uma única mensagem; não compartilhe objetos entre tickets para fazer deduplicação neste bloco.

O nome original nunca compõe um caminho de filesystem ou a chave do storage. Gere a chave no servidor com identificadores internos e componente aleatório. Preserve o nome de exibição válido, inclusive acentos, sem usá-lo como identificador de segurança.

Não grave conteúdo binário, base64 ou URLs temporárias no banco. Não coloque chaves do storage em DTOs públicos. ETag não substitui o SHA-256 do conteúdo.

Crie migration aditiva com timestamp novo. Não altere migrations aplicadas dos blocos anteriores. Mensagens antigas continuam válidas e passam a retornar `attachments: []`; não invente anexos, mensagens ou eventos no backfill. Teste tanto banco vazio quanto banco com histórico do Bloco 5.

## 7. Storage privado e ambiente local

Use object storage compatível com S3. Escolha uma implementação local executável em Docker, verifique sua distribuição e compatibilidade atuais e fixe a versão/imagem utilizada. Documente a escolha no ADR; não use uma tag ou imagem presumida sem testar sua disponibilidade.

Entregue configuração funcional para:

- serviço local com volume persistente e healthcheck;
- provisionamento idempotente de bucket privado;
- credenciais da aplicação com acesso limitado ao bucket necessário, separadas de credenciais administrativas;
- ambientes de desenvolvimento e teste com buckets distintos;
- endpoint, região, bucket, credenciais, assinatura e path-style quando necessário;
- endpoint de download acessível pelo navegador, inclusive quando a API roda em container;
- `.env.example` com variáveis documentadas e sem segredos reais.

As configurações de teste devem poder sobrescrever as de desenvolvimento de modo explícito. Nenhuma credencial de storage vai para `VITE_*`, JavaScript do navegador ou controle de versão.

Use TLS nos ambientes remotos; HTTP fica restrito ao desenvolvimento/teste local. Documente persistência, backup e recuperação de metadados e objetos em conjunto: restaurar somente PostgreSQL não recupera os arquivos. Descreva uma verificação de restauração em ambiente isolado, sem executar operações em dados de produção.

Não torne o bucket público. Confirme que um GET sem assinatura não permite ler um objeto conhecido. Não use pasta estática da API, `public/` do frontend ou banco como fallback silencioso.

O endpoint usado para assinar a URL deve ser alcançável pelo navegador. Não troque host, caminho ou query depois de assinar. Se a implementação exigir CORS no storage, limite-o às origens e métodos utilizados; não configure wildcard de escrita por conveniência.

O upload deste bloco passa pela API. Não implemente upload direto por URL de PUT assinada, multipart S3 de arquivos grandes ou microserviço de mídia. Evite uma fila externa: um comando de limpeza em lotes é suficiente para as pendências desta etapa.

Valide configuração ao iniciar. Trate indisponibilidade do provedor com erro estável e observabilidade, preservando as leituras do chamado que não dependem de baixar arquivos. Integre a dependência à estratégia de readiness existente e documente seu comportamento. Healthchecks e GETs de negócio não provisionam buckets nem alteram dados.

## 8. Limites e validação dos arquivos

Adote estes valores iniciais, centralizados, documentados e validados:

| Regra | Valor deste bloco |
| --- | --- |
| Tamanho de um arquivo | De 1 byte a 10 MiB, inclusive |
| Quantidade por mensagem | Até 5 anexos |
| Soma dos anexos por mensagem | Até 25 MiB |
| Pendências ativas por usuário/Workspace/ticket | Até 10, contando uploads em andamento |
| Concorrência do compositor | Até 2 uploads simultâneos |
| Novas tentativas de upload | Até 20 por 5 minutos por usuário e Workspace |
| Expiração de upload pronto e não associado | 24 horas após conclusão |
| URL de download | Até 60 segundos de validade |

MiB corresponde a 1.048.576 bytes. A interface deve refletir os mesmos limites, mas o servidor é a autoridade. Para uploads em andamento, defina timeout e prazo de reserva finitos, distintos das 24 horas de um arquivo pronto, e documente como reservas abandonadas são liberadas.

Allowlist inicial:

| Extensões | Conteúdo aceito |
| --- | --- |
| `.png` | PNG |
| `.jpg`, `.jpeg` | JPEG |
| `.webp` | WebP |
| `.pdf` | PDF |
| `.txt`, `.log` | Texto UTF-8 válido, sem bytes NUL |

Recuse os demais formatos nesta entrega, incluindo HTML, SVG, executáveis, arquivos compactados e documentos de Office. Não descompacte, execute ou renderize o conteúdo. A expansão dessa lista exige regra e teste explícitos.

Validação obrigatória:

1. Valide extensão normalizada, MIME declarado e conteúdo efetivo. MIME informado pelo navegador não basta. Use detecção compatível com a versão da stack e tratamento explícito para texto.
2. Tolere `application/octet-stream` ou MIME ausente somente quando a detecção e a extensão permitirem identificar um formato aceito sem inconsistência. Documente o mapa de compatibilidade de MIME.
3. Conte bytes recebidos no servidor, inclusive sem `Content-Length`. Pare o processamento ao ultrapassar o limite e descarte a gravação incompleta.
4. Limite partes e campos multipart; aceite um único campo de arquivo chamado `file`. Não permita consumo de memória proporcional a uploads ilimitados.
5. Recuse nome vazio, controles, CR/LF, NUL e separadores de caminho. Limite o nome a 255 caracteres. Escape sua exibição e construa `Content-Disposition` com utilitário apropriado, incluindo nomes Unicode.
6. Calcule SHA-256 do conteúdo aceito. Nome, extensão e assinatura não provam ausência de malware; não apresente selo de “arquivo seguro” ou “verificado por antivírus” sem execução real desse controle.
7. Aplique autenticação, origem/CSRF e limites antes de consumir o corpo pesado. Multipart não pode contornar as proteções já utilizadas pela sessão.
8. Faça a reserva de pendências atomicamente, para que requisições paralelas não ultrapassem o limite. Revalide quantidade, soma de tamanhos e ausência de duplicatas ao confirmar a mensagem.

Antivírus e desarme de conteúdo não fazem parte da implementação mínima deste bloco. Registre essa limitação e o ponto de extensão, sem criar um serviço vazio nem enviar arquivos empresariais a scanners externos.

## 9. Contratos da API

Preserve os endpoints atuais. Adicione estes recursos, seguindo o envelope de erros existente:

| Método e rota | Comportamento |
| --- | --- |
| `POST /tickets/:ticketId/attachments` | Receber um arquivo multipart e devolver seus metadados após conclusão válida |
| `GET /tickets/:ticketId/attachments` | Listar anexos confirmados, com audiência e paginação |
| `POST /tickets/:ticketId/attachments/:attachmentId/download-url` | Autorizar e emitir URL temporária para um anexo confirmado |
| `DELETE /tickets/:ticketId/attachments/:attachmentId` | Cancelar pendência própria; nunca apagar anexo confirmado |
| `POST /tickets/:ticketId/messages` | Contrato existente acrescido de `attachmentIds` opcional |

### 9.1 Upload

Receba `kind` e `clientUploadId` na query validada, e somente o arquivo no corpo multipart. Assim, autorização e reserva não dependem da ordem de campos dentro do stream.

```text
POST /tickets/:ticketId/attachments?kind=INTERNAL_NOTE&clientUploadId=<uuid>
Content-Type: multipart/form-data; boundary=<gerado pelo cliente>

file: <arquivo>
```

Não construa manualmente o boundary no frontend. O helper HTTP deve distinguir JSON de `FormData`, preservando cookies, confirmação de Workspace e tratamento de erros.

Retorne 201 apenas quando o objeto estiver completo e o registro estiver `READY`. Retorne DTO com ID, nome, tipo validado, tamanho, modalidade pretendida, estado e expiração. Não devolva URL de download de pendência nem chave interna.

Repita a mesma chave sem criar objetos duplicados: mesmo ator, ticket, modalidade, nome e conteúdo real retornam o registro original com 200; divergência retorna conflito. Compare o conteúdo por hash calculado pelo servidor, inclusive no replay, sem confiar em hash fornecido pelo cliente e sem sobrescrever o objeto anterior. Gere um novo `clientUploadId` para cada arquivo selecionado; preserve-o em tentativas de recuperar uma resposta perdida.

Requisições simultâneas com chave em processamento retornam conflito retentável. Pendência expirada, cancelada ou falha exige uma nova chave; explique esse resultado à interface. Um upload já associado pode ter seu sucesso original reconhecido em replay autorizado, mas não fica disponível para associação a outra mensagem. Autorização atual precede todos esses retornos; o estado atual do ticket não transforma a recuperação de um sucesso já confirmado em um upload novo.

### 9.2 Mensagem com anexos

Acrescente ao schema estrito existente:

```json
{
  "kind": "INTERNAL_NOTE",
  "content": "Print e log recebidos durante a análise.",
  "clientMessageId": "bf1e6b65-dcd6-46f0-b891-c8890b6b2586",
  "attachmentIds": [
    "7a28286f-89f1-46c7-9bd8-3e2b2d94a687"
  ]
}
```

Ausência de `attachmentIds` equivale a lista vazia, mantendo compatibilidade. Valide UUIDs, máximo de cinco e ausência de IDs repetidos. Todos devem estar prontos, não expirados, pertencer ao autor, Workspace e ticket e ter modalidade compatível.

Estenda a identidade idempotente da mensagem ao conjunto normalizado de anexos. A ordem dos IDs não muda o envio lógico. Uma chave com arquivos diferentes retorna `MESSAGE_ID_CONFLICT`.

Resolva replay autorizado de mensagem já confirmada antes de exigir novamente que seus anexos estejam `READY`: eles já estarão `ATTACHED`. Isso também preserva a recuperação de resposta perdida depois de o ticket ter sido fechado. Replay não cria nova auditoria de associação, versão ou evento.

Mensagem, associação de todos os anexos, evento, auditoria e efeitos de estado precisam confirmar na mesma transação do banco. Incremento de versão e sequência seguem a disciplina do Bloco 5. Se um arquivo for inválido ou falhar uma escrita, não publique uma mensagem parcialmente anexada.

### 9.3 Listagem e timeline

Use `audience=INTERNAL|PUBLIC`, `limit` de 1–100, padrão 20, e cursor opaco seguindo a convenção existente. Ordene de forma determinística e documente a direção da paginação.

Inclua em cada mensagem uma coleção de metadados seguros: ID, nome de exibição, MIME validado, tamanho e data pertinente. A projeção pública mantém seus demais campos restritos; não passe o objeto Prisma inteiro ao serializador.

Carregue anexos em lote, evitando uma consulta por mensagem. URLs temporárias não integram a resposta da timeline, a listagem nem o cache persistente da aplicação. O cliente solicita download no momento da ação.

### 9.4 Download

Verifique sessão, membership atual, ticket, anexo confirmado, audiência e permissões antes de assinar. Retorne `{ url, expiresAt }`, sem cache compartilhado. Configure a resposta do objeto como download com `Content-Disposition: attachment`, MIME validado e política de cache privada compatível com o requisito de acesso temporário.

Assine apenas o objeto derivado do registro autorizado. Não aceite URL, chave ou caminho arbitrário na requisição. Arquivo ausente no storage deve gerar diagnóstico controlado, sem vazar configuração interna.

Uma URL assinada é uma credencial temporária para quem a possui. A remoção de um usuário impede novas emissões, mas não garante revogação imediata de uma URL já emitida. Expiração limita novos acessos; não promete interromper uma transferência iniciada antes dela. Documente esse limite e use o prazo curto definido neste bloco.

### 9.5 Cancelamento e erros

O cancelamento deve ser idempotente para a própria pendência. Anexo já confirmado retorna 409; não implemente exclusão física de arquivos históricos pela API normal.

Mantenha `{ error: { code, message, requestId } }`. Diferencie validação, 401/403/404, arquivo maior que o permitido (413), formato não aceito (415), limite de tentativas (429), conflitos de chave/estado/expiração (409) e indisponibilidade de storage (503). Preserve os códigos existentes de mensagem, versão e Workspace quando aplicáveis. Não retorne stack, credenciais, URLs assinadas ou mensagens brutas do provedor.

## 10. Transações, falhas e limpeza

PostgreSQL e object storage não participam de uma transação única. Implemente compensação explícita:

1. Em transação curta, valide acesso, reserve a pendência e sua chave exclusiva, respeitando os limites.
2. Fora da transação do banco, receba, valide e grave o objeto privado com recursos limitados.
3. Em nova transação curta, revalide contexto e marque `READY`, persistindo tamanho e hash reais.
4. Ao registrar a mensagem, associe os arquivos na mesma transação do histórico, sem chamada de rede ao storage sob o lock do ticket.

Não mantenha transação Prisma aberta durante upload, download ou exclusão no provedor. Preserve a ordem de locks do Bloco 5 e acrescente locks/atualizações condicionais dos anexos em ordem determinística.

Se a gravação de objeto concluir e o banco falhar, tente compensar e mantenha referência suficiente para limpeza posterior. Se a compensação falhar ou o processo morrer, o objeto deve continuar privado e recuperável pela rotina de reconciliação. Não deixe objetos sem qualquer vínculo rastreável com uma reserva.

Entregue um comando real, idempotente e em lotes, para expirar reservas abandonadas e pendências vencidas, além de repetir exclusões físicas pendentes. Ele deve:

- selecionar apenas registros elegíveis, com estado e prazo conferidos no banco;
- disputar atomicamente a pendência com a confirmação da mensagem;
- marcar o estado que impede associação antes de apagar o objeto;
- repetir uma exclusão interrompida sem falhar porque o objeto já não existe;
- registrar falhas e quantidade processada, sem conteúdo de arquivos;
- nunca apagar um anexo confirmado ou dados de outro ambiente;
- possuir modo de inspeção sem exclusão e comando explícito de execução.

Depois de uma limpeza vencer a disputa, a confirmação deve falhar de forma legível. Depois de uma confirmação vencer, a limpeza deve ignorar o arquivo. Teste essa concorrência.

Não aplique uma regra de expiração automática por prefixo a objetos que permanecem com a mesma chave depois de confirmados. Isso apagaria evidências válidas. Neste bloco, o banco dirige a limpeza das pendências.

A expiração de pendências em 24 horas não é a política de retenção dos anexos confirmados. Documente que estes acompanham o histórico, que a retenção operacional ainda deve ser definida antes de produção e que a remoção governada pertence ao fluxo futuro apropriado. Não invente prazo legal nem implemente apagamento periódico de evidências publicadas.

## 11. Auditoria e observabilidade

Registre ações com nomes compatíveis com a convenção atual, equivalentes a:

- upload concluído;
- anexo associado à mensagem;
- pendência cancelada ou expirada;
- autorização/URL de download emitida.

Auditoria de associação participa da transação da mensagem. Datas e atores vêm do servidor. Operação automática de limpeza identifica seu executor de sistema conforme o padrão do projeto.

Não descreva uma URL emitida como “download realizado”: a aplicação ainda não observou a transferência. Não inclua binário, texto de arquivo, credenciais ou query assinada nos logs. Evite repetir nomes sensíveis em logs técnicos; IDs, resultado, bytes, duração e requestId normalmente bastam.

Permita distinguir falha de validação, autorização, limite, storage e banco. Inclua os novos endpoints na observabilidade já existente, sem criar dashboard ou serviço externo obrigatório para este bloco.

## 12. Interface de atendimento

Integre os componentes ao detalhe atual do ticket e ao design system existente.

No compositor:

- seleção de múltiplos arquivos por botão acessível; arrastar arquivos é opcional;
- texto com formatos aceitos e limites relevantes;
- lista de nome, tamanho e estado real: aguardando, enviando, pronto ou falhou;
- remover/cancelar pendência e tentar novamente quando cabível;
- mensagem clara quando a modalidade precisa ser mantida por causa dos arquivos;
- envio habilitado somente quando texto e anexos estiverem válidos e todos os uploads selecionados tiverem concluído;
- prevenção de duplo envio e preservação do rascunho em falha de rede, versão ou estado.

Não simule porcentagem de upload. Se não houver progresso real disponível no transporte adotado, use um indicador indeterminado.

No histórico e na seção de arquivos do chamado, mostre nome, tipo, tamanho e ação de baixar. Preserve a distinção entre nota interna e conversa pública. Não mostre prévia executável de HTML, SVG, PDF ou texto vindo do arquivo. Explique erros de acesso, expiração e indisponibilidade de modo acionável.

Respeite a matriz de permissões: Analista consulta e baixa o que pode ler, sem botões de upload. O servidor deve rejeitar uma tentativa equivalente feita fora da interface.

Trate teclado, foco, rótulos, estado de carregamento e mensagens de erro anunciadas por tecnologia assistiva. Nomes longos não podem quebrar o layout. Use os componentes existentes antes de criar variações visuais.

Inclua uploads e confirmação de mensagem no controle de mutações pendentes. Preserve a proteção já existente para mudança de Workspace/logout; ao abandonar um ticket, cancele requisições quando possível e ignore respostas tardias. Separe rascunhos e caches por Workspace e ticket. Um upload iniciado no Workspace A nunca pode aparecer no compositor do Workspace B.

Cancelamento no navegador não comprova remoção no servidor: tente a operação de cancelamento aplicável e deixe a expiração cobrir uploads abandonados. Revogue URLs locais de preview se alguma for utilizada, sem persistir arquivos ou URLs assinadas em armazenamento do navegador.

## 13. Testes e critérios de aceite

Acrescente testes que protejam os novos contratos e falhas reais. Preserve os testes dos blocos anteriores e os ajustes já validados pelo usuário. Não persiga contagem artificial de testes.

### 13.1 Domínio, banco e API

Cubra, no mínimo:

1. Matriz de permissões, modalidades, limites e estados do ticket.
2. Migration em banco vazio e banco com histórico do Bloco 5; histórico anterior preservado.
3. Upload de arquivo válido com bytes realmente gravados no storage privado e metadados coerentes no banco.
4. Extensão/MIME/conteúdo incompatíveis, formato proibido, nome inválido, arquivo vazio, partes extras e estouro de tamanho com e sem `Content-Length`.
5. Isolamento entre Workspaces e entre dois tickets do mesmo Workspace; substituição de IDs em todas as rotas.
6. Projeção pública sem metadados ou contagens de arquivos internos, inclusive com cursor forjado.
7. Pendência de outro autor, expirada, cancelada, já associada ou de outra modalidade rejeitada ao confirmar mensagem.
8. Upload repetido e concorrente, conteúdo diferente com mesma chave, mensagem repetida e ordem diferente dos mesmos IDs.
9. Replay de mensagem confirmada após fechamento sem duplicação de anexo, evento, auditoria de associação ou versão.
10. Falha transacional na mensagem/auditoria: nenhuma associação parcial; os arquivos continuam pendentes até nova tentativa ou limpeza.
11. Falha do storage, interrupção do upload e falha do banco depois da gravação: arquivo privado, estado rastreável e compensação/limpeza possível.
12. Limite de pendências sob concorrência; soma de bytes validada no servidor.
13. Disputa entre confirmar, cancelar e expirar um upload, com apenas um resultado válido e sem apagar anexo confirmado.
14. Download autorizado retorna os bytes esperados; GET sem assinatura e novas emissões sem permissão são negados; expiração de assinatura é verificada sem esperar longos prazos no teste.
15. Membership/papel alterados e sessão expirada impedem novas operações, inclusive replays e emissão de URL.

Use PostgreSQL real e um serviço S3 compatível real para os caminhos críticos de integração. Dublês são adequados para injetar falhas específicas, mas não substituem os testes do adaptador, privacidade e download.

Os testes devem exigir `TEST_DATABASE_URL` e configuração explícita de storage de teste. Não faça fallback para o banco/bucket de desenvolvimento. Preserve o helper de proteção de banco existente e acrescente proteção equivalente ao storage. Separe registros e objetos por execução e limpe apenas os recursos pertencentes ao teste.

### 13.2 Componentes e E2E

Cubra limites, estado do compositor, erros, cancelamento, ausência de controles para Analista, troca de contexto e resposta tardia.

No Playwright, acrescente fluxos que:

- autenticam, criam o contexto necessário e registram mensagem com arquivo real;
- recarregam e verificam o anexo na mensagem correta;
- baixam o arquivo e conferem seu conteúdo;
- diferenciam anexo interno de público, também conferindo os contratos da API;
- mostram rejeição de arquivo inválido sem criar mensagem/evento;
- demonstram leitura/download do Analista e bloqueio de escrita;
- preservam os fluxos existentes de conversa, espera, retomada, resolução e reabertura.

Use arquivos pequenos, determinísticos e sem dados pessoais reais. Escolha seletores por papel/rótulo, com escopo e nome exatos quando necessário. Sincronize pela condição observável ou resposta pertinente. Não resolva falhas com `waitForTimeout`, aumento indiscriminado de timeout, `skip`, retries que escondem defeitos ou reutilização de servidor com build antigo.

### 13.3 Evidência de conclusão

O bloco estará concluído quando:

- o fluxo de upload → mensagem → recarga → download funcionar;
- anexos internos e de outro Workspace permanecerem protegidos;
- arquivos inválidos não forem associados nem disponibilizados publicamente;
- concorrência e falhas não produzirem associação parcial ou exclusão de histórico;
- a limpeza de pendências funcionar de modo verificável;
- migrations, lint, typecheck, testes, build e E2E pertinentes passarem;
- configuração local, CI e documentação corresponderem ao código entregue.

Não apresente checks não executados como aprovados. Diferencie resultado real, bloqueio de ambiente e confirmação anterior fornecida pelo usuário.

## 14. Instalação, validação e operação no Windows

Entregue instruções PowerShell testáveis a partir da raiz do repositório. O usuário trabalha em Windows, usa pnpm e pode iniciar API e frontend em terminais separados.

Documente a sequência efetiva:

1. Conferir branch/commit, versões exigidas e Docker acessível.
2. Instalar com `pnpm install --frozen-lockfile`, após entregar o lockfile atualizado para as novas dependências.
3. Acrescentar somente as variáveis necessárias ao `.env`, preservando o existente.
4. Subir PostgreSQL e storage com os nomes reais do Compose, esperar healthchecks e provisionar bucket/credenciais pelo comando entregue.
5. Gerar Prisma Client e aplicar migrations com `pnpm db:generate` e `pnpm db:migrate:deploy`.
6. Executar lint, typecheck e build; preparar banco e bucket isolados de teste.
7. Rodar testes de integração com as duas dependências reais.
8. Preparar contas E2E e executar Playwright com builds atuais de API/web e storage de teste.
9. Restaurar as variáveis anteriores e iniciar desenvolvimento para a conferência manual.

Use os scripts existentes `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm test:e2e:prepare`, `pnpm test:e2e` e verificações de segurança aplicáveis. Se novos scripts forem necessários para storage, testes ou limpeza, implemente-os antes de citá-los como comandos disponíveis.

Ao alterar variáveis de teste, capture seus valores anteriores e restaure-os em `finally`, inclusive credenciais E2E e storage. Não deixe o servidor de desenvolvimento apontando para dados de teste. Uma falha de preparação deve interromper a sequência com mensagem específica.

Garanta que as variáveis cheguem aos processos executados pelo Turbo/Playwright. A configuração de E2E não pode usar silenciosamente o servidor de desenvolvimento. Gere o build antes do teste quando Playwright utilizar `dist` e `vite preview`.

Atualize a CI para subir/provisionar o storage isolado, aplicar migrations e executar os novos testes, com cleanup restrito à execução. Testes críticos não podem aparecer como aprovados por terem sido ignorados. Não prescreva reset de banco ou exclusão de volume para resolver uma migration falha.

Inclua uma verificação manual curta: arquivo em nota interna, arquivo em resposta, recarga, download, usuário Analista, erro de formato e limpeza de pendência. Documente também como executar a API em um terminal e a web em outro usando os scripts reais do projeto.

## 15. Git e commits profissionais

Preserve os commits já concluídos do Bloco 5. Organize a nova entrega em unidades coerentes; esta é a divisão inicial:

| Commit sugerido | Conteúdo |
| --- | --- |
| `feat(attachments): add attachment schema and access policy` | Modelo, migration, regras, RBAC e testes dessa camada |
| `feat(attachments): add private storage and message attachment API` | Adaptador, infraestrutura local, upload, download, associação, limpeza, auditoria e integração |
| `feat(attachments): add attachment upload and download UI` | Compositor, histórico, listagem, estados de erro, acessibilidade, componentes e E2E |
| `docs(attachments): document storage setup and validation` | ADRs, contratos, guia Windows, retenção/limitações e evidências reais |

Se o segundo commit ficar grande demais, separe infraestrutura/adaptador e integração de conversa em commits adicionais, mantendo dependências e revisão compreensíveis. Inclua `package.json`, lockfile, CI e configuração no commit que introduz a necessidade, não em um lote residual sem explicação.

Antes de cada commit, revise `git status --short`, `git diff --cached --check` e `git --no-pager diff --cached`. Selecione caminhos ou hunks conscientemente. Não use `git add .` para misturar mudanças do usuário, segredos ou arquivos temporários.

Ao terminar, apresente o histórico e o estado do Git. Uma tentativa repetida com `nothing to commit, working tree clean` é uma operação sem alterações, não evidência de perda do commit anterior.

Se a entrega precisar ser aplicada por arquivos/patches na máquina do usuário, informe a base exata e entregue patches ordenados e verificáveis. Os comandos PowerShell devem inicializar todas as variáveis de caminho e verificar a existência dos arquivos; não dependam de variáveis definidas em uma sessão antiga. Diferencie aplicar mudanças ao working tree de selecionar mudanças no índice e permita reconhecer uma aplicação já realizada.

Não invente hashes de commits quando o ambiente não possuir o repositório Git correto. Não faça push, merge, deploy ou reescrita de histórico por inferência a partir desta especificação.

## 16. Documentação e entrega final

Atualize README, VALIDATION, arquitetura e contrato de conversa. Acrescente:

- `docs/specs/prompt-06-attachments-storage.md`, correspondente ao escopo executado;
- contrato da API de anexos, erros, limites, exemplos e regras de audiência;
- documentação de operação local/CI e limpeza de pendências;
- ADR sobre storage privado e outro sobre ciclo de upload/associação/consistência, caso a separação ajude a revisão;
- registro da execução dos checks e limitações concretas.

Use os próximos números livres de ADR. Não reutilize os números exemplificativos do Documento Mestre: no projeto real, ADRs anteriores já têm outros assuntos.

Na resposta de entrega da implementação, informe:

1. O comportamento implementado e como verificá-lo localmente.
2. A base utilizada, migration nova e configuração necessária.
3. Os checks efetivamente executados, resultados e bloqueios reais.
4. Os commits criados ou os patches preparados para revisão.
5. As limitações: formatos aceitos, URL temporária, ausência de antivírus quando aplicável e retenção de anexos confirmados ainda sujeita à política operacional.

Implemente o escopo completo deste bloco antes de avançar. O bloco seguinte será **Problemas técnicos e relacionamento N:N com chamados**; preserve a separação entre Ticket e problema técnico.

## Referências técnicas complementares

Além do Documento Mestre e do código atual, consulte as documentações oficiais compatíveis com as versões efetivamente instaladas. As referências abaixo fundamentam os cuidados de upload e as limitações da assinatura; não determinam os limites de produto escolhidos neste prompt:

- [OWASP — File Upload Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html): controles complementares de validação, autorização e armazenamento.
- [Amazon S3 — Download and upload objects with presigned URLs](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html): acesso por posse da URL, validade e comportamento da expiração.

**Comando final para quem executará este prompt:** analise o checkout atual, registre o plano e a base de implementação, desenvolva o Bloco 6 conforme estas regras e conclua a entrega com código integrado, testes, documentação e histórico revisável. Não substitua a implementação por apenas um plano ou scaffold.
