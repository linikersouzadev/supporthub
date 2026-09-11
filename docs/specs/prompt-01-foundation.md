Você é o engenheiro de software responsável pela implementação do **SupportHub**, uma plataforma de operação de suporte, conhecimento e acompanhamento de clientes.

Este é o primeiro bloco de uma implementação incremental. Não tente construir o produto inteiro neste momento.

Sua responsabilidade nesta etapa é criar uma **fundação técnica limpa, executável, testável e preparada para receber os módulos de negócio nas próximas etapas**.

---

# 1. CONTEXTO DO PRODUTO

O SupportHub nasce para centralizar uma operação de suporte atualmente distribuída entre:

- grupos de WhatsApp;
- mensagens diretas;
- ligações;
- e-mails;
- treinamentos;
- retreinamentos.

O sistema será o registro oficial das interações que necessitem de acompanhamento, histórico, análise técnica, treinamento ou decisão.

No futuro o produto poderá se tornar SaaS, portanto deve nascer com isolamento lógico por `Workspace`, mesmo que inicialmente apenas um workspace seja utilizado.

O produto NÃO deve ser construído como um clone genérico de Zendesk.

Os principais domínios futuros serão:

- autenticação e identidade;
- workspace;
- usuários internos;
- organizações/clientes;
- empreendimentos;
- contatos;
- chamados;
- mensagens;
- timeline;
- anexos;
- problemas técnicos;
- base de conhecimento;
- treinamentos;
- relatórios;
- administração;
- auditoria.

Nesta primeira etapa, entretanto, NÃO implemente essas funcionalidades de negócio além da infraestrutura estritamente necessária.

---

# 2. OBJETIVO DESTE BLOCO

Criar o projeto-base completo contendo:

- monorepo;
- frontend;
- backend;
- pacotes compartilhados;
- PostgreSQL local;
- ORM;
- sistema de migrations;
- validação de ambiente;
- configuração compartilhada de TypeScript;
- lint;
- formatter;
- testes;
- logging estruturado;
- tratamento global de erros;
- request/correlation ID;
- health check;
- readiness check;
- Docker Compose para desenvolvimento;
- pipeline inicial de CI;
- documentação técnica;
- ADRs iniciais;
- scripts de desenvolvimento;
- estrutura preparada para os módulos posteriores.

Ao término deste prompt, um desenvolvedor deve conseguir:

1. clonar o projeto;
2. instalar dependências;
3. subir PostgreSQL;
4. executar migrations;
5. iniciar frontend e backend;
6. acessar o frontend;
7. acessar `/health`;
8. acessar `/ready`;
9. executar lint;
10. executar typecheck;
11. executar testes;
12. executar build completo.

Tudo deve funcionar.

---

# 3. DECISÕES ARQUITETURAIS OBRIGATÓRIAS

Use um **monólito modular**, não microserviços.

Apesar de frontend e API terem processos independentes, o backend deve ser tratado como uma única aplicação modular.

Não crie microserviços.

Não crie event bus distribuído.

Não introduza Kafka, RabbitMQ, Redis ou filas nesta etapa.

Não introduza Kubernetes.

Evite abstrações para problemas que ainda não existem.

A arquitetura deve favorecer simplicidade operacional e separação clara de domínio.

---

# 4. STACK DEFINIDA

Utilize:

## Runtime e linguagem

- Node.js
- TypeScript
- TypeScript em modo `strict`

## Package manager

- pnpm

## Monorepo

Utilize pnpm workspaces.

Pode utilizar Turborepo para orquestrar:

- dev;
- build;
- lint;
- typecheck;
- test.

Não dependa do Turborepo para lógica de aplicação.

## Frontend

- React
- TypeScript
- Vite
- React Router
- TanStack Query

Não implemente ainda as telas finais do produto.

Crie apenas uma estrutura visual mínima comprovando que a aplicação está funcionando.

## Backend

- Node.js
- TypeScript
- Fastify

Utilize plugins e módulos de forma organizada.

Não crie um arquivo gigantesco contendo toda a aplicação.

## Banco

- PostgreSQL

## ORM

- Prisma

O ORM deve permanecer isolado na camada de persistência.

Não exponha tipos gerados pelo Prisma diretamente para o frontend.

## Validação

- Zod

Utilize validação explícita para:

- variáveis de ambiente;
- inputs;
- contratos HTTP quando aplicável.

## Testes

- Vitest

Preparar também a estrutura para Playwright, mas nesta etapa basta um smoke test E2E simples se ele puder ser executado de forma confiável.

## Logging

Utilizar logging estruturado do ecossistema Fastify/Pino.

Nunca usar `console.log` como mecanismo principal de observabilidade do backend.

---

# 5. ESTRUTURA DO REPOSITÓRIO

A raiz deve seguir aproximadamente:

supporthub/
apps/
web/
api/

packages/
domain/
db/
ui/
config/

docs/
adr/
architecture/

.github/
workflows/

docker-compose.yml
package.json
pnpm-workspace.yaml
turbo.json
.gitignore
.editorconfig
.env.example
README.md

Você pode realizar pequenos ajustes caso sejam tecnicamente necessários, mas preserve a intenção arquitetural.

---

# 6. RESPONSABILIDADE DE CADA ÁREA

## apps/web

Responsável por:

- aplicação React;
- rotas;
- providers;
- queries/mutations;
- feature folders;
- composição das páginas.

Nesta etapa crie somente:

- App;
- roteamento;
- layout-base;
- página inicial técnica;
- página 404;
- tratamento básico de erro;
- provider do TanStack Query.

A página inicial pode mostrar:

SupportHub

Status da API: online/offline

Ela deve realizar uma chamada real ao endpoint `/health`.

Não construa ainda Dashboard, Tickets ou Clientes.

---

## apps/api

Responsável por:

- composição HTTP;
- bootstrap da aplicação;
- plugins;
- middleware/hooks;
- módulos futuros;
- tratamento de erros;
- logging;
- health/readiness.

Estruture algo semelhante a:

src/
app/
config/
plugins/
modules/
shared/

Não transforme `shared` em depósito genérico.

Todo código futuro de negócio deverá morar dentro de módulos reconhecíveis pelo domínio.

---

## packages/domain

Será utilizado futuramente para:

- tipos de domínio;
- value objects;
- regras puras;
- estados;
- políticas;
- contratos realmente compartilháveis.

Nesta etapa mantenha-o pequeno.

Não invente regras de Ticket antes do bloco responsável por Tickets.

Pode incluir apenas infraestrutura mínima que faça sentido.

---

## packages/db

Responsável por:

- Prisma schema;
- Prisma Client;
- migrations;
- seed;
- helpers de conexão;
- lifecycle de conexão;
- adapters/repositories posteriormente.

Não misture controllers HTTP aqui.

---

## packages/ui

Será o núcleo do design system.

Nesta etapa configure apenas o pacote e alguns fundamentos extremamente simples, por exemplo:

- Button;
- tokens CSS;
- utilidades realmente necessárias.

Não construa dezenas de componentes antecipadamente.

---

## packages/config

Centralize configurações compartilhadas como:

- TypeScript;
- ESLint;
- Prettier, quando aplicável.

Evite duplicação de configuração entre aplicações.

---

# 7. BANCO DE DADOS

Utilize PostgreSQL via Docker Compose para desenvolvimento local.

Forneça:

- serviço PostgreSQL;
- volume persistente;
- healthcheck;
- porta configurável;
- credenciais apenas para ambiente local.

Nenhum segredo real deve ser versionado.

Crie `.env.example`.

Exemplo conceitual:

DATABASE\_URL=
PORT=
WEB\_ORIGIN=
NODE\_ENV=

Faça validação dessas variáveis com Zod no backend.

A aplicação deve falhar no startup com mensagem compreensível quando configuração obrigatória estiver inválida.

---

# 8. PRISMA E MIGRATIONS

Configure Prisma corretamente.

Neste primeiro bloco NÃO modele todo o banco do SupportHub.

Evite criar prematuramente:

- Ticket;
- Organization;
- Project;
- Contact;
- TechnicalProblem;
- KnowledgeArticle;
- TrainingSession.

Esses modelos serão implementados em blocos específicos.

Caso Prisma necessite de uma primeira migration estrutural, mantenha-a mínima.

Não invente schema de negócio apenas para preencher o banco.

Crie infraestrutura para:

- `db:generate`;
- `db:migrate`;
- `db:migrate:dev`;
- `db:studio`;
- `db:seed`, quando necessário.

Documente todos os comandos.

---

# 9. API

Crie inicialmente:

GET /health

Resposta esperada semelhante a:

{
"status": "ok"
}

Esse endpoint deve indicar que o processo HTTP está vivo.

Crie:

GET /ready

O readiness deve verificar pelo menos a conexão com PostgreSQL.

Resposta saudável:

{
"status": "ready",
"dependencies": {
"database": "up"
}
}

Se banco estiver indisponível, o endpoint deve retornar status HTTP apropriado e não fingir que a aplicação está pronta.

---

# 10. CORRELATION / REQUEST ID

Toda requisição deve possuir identificador rastreável.

Use o mecanismo apropriado do Fastify ou implemente uma solução pequena e clara.

O identificador deve:

- aparecer nos logs;
- estar disponível durante o request;
- preferencialmente ser retornado em header de resposta.

Exemplo:

x-request-id

Não registre dados sensíveis desnecessariamente.

---

# 11. TRATAMENTO GLOBAL DE ERROS

Crie uma estratégia única para erros HTTP.

O contrato-base deve seguir conceito semelhante a:

{
"error": {
"code": "INTERNAL\_ERROR",
"message": "Ocorreu um erro inesperado.",
"requestId": "..."
}
}

Não envie stack trace ao cliente em produção.

Em desenvolvimento, logs podem conter informações técnicas adequadas.

Crie uma classe ou estrutura de erro de aplicação somente se realmente melhorar consistência.

Evite criar hierarquias excessivas de exceptions.

Prepare códigos estáveis como:

- VALIDATION\_ERROR
- NOT\_FOUND
- FORBIDDEN
- UNAUTHORIZED
- INTERNAL\_ERROR

Eles poderão ser expandidos posteriormente.

---

# 12. CORS E HEADERS

Configure CORS para aceitar apenas a origem configurada em `WEB_ORIGIN`.

Não use `origin: true` indiscriminadamente.

Adicione headers básicos de segurança com solução adequada ao Fastify.

Não implemente autenticação ainda.

---

# 13. FRONTEND

O frontend deve possuir estrutura escalável por feature.

Evite:

components/
services/
utils/

como grandes depósitos globais.

Estrutura conceitual aceitável:

src/
app/
features/
shared/
styles/

`app`:

- bootstrap;
- router;
- providers.

`features`:

- domínios/telas futuras.

`shared`:

- infraestrutura verdadeiramente transversal.

Crie somente o necessário nesta etapa.

---

# 14. DESIGN BASE

Não faça o design final.

Crie apenas uma base visual profissional e neutra.

Configure CSS variables para tokens futuros:

- background;
- foreground;
- surface;
- border;
- primary;
- success;
- warning;
- danger;
- muted;
- spacing;
- radius.

A interface deve seguir posteriormente uma ferramenta operacional:

- clara;
- legível;
- neutra;
- funcional;
- sem ornamentação excessiva.

Não perca tempo criando dashboard fictício nesta etapa.

---

# 15. ACESSIBILIDADE BASE

Desde a fundação:

- HTML semântico;
- foco visível;
- labels adequados;
- contraste razoável;
- navegação básica por teclado;
- respeitar `prefers-reduced-motion`.

Não utilizar apenas cor para comunicar erro/estado.

---

# 16. SEGURANÇA DA FUNDAÇÃO

Mesmo sem autenticação ainda:

- segredos nunca no Git;
- `.env` no `.gitignore`;
- validação de ambiente;
- CORS explícito;
- headers de segurança;
- payload/body limits razoáveis;
- tratamento seguro de erros;
- dependências mínimas;
- nenhuma credencial hardcoded;
- nenhum token fictício que pareça real.

Não implemente segurança “fake”.

Quando algo pertencer a uma etapa futura, documente como pendência em vez de simular proteção.

---

# 17. OBSERVABILIDADE

Backend:

- logs estruturados;
- request ID;
- duração da request;
- status code;
- erros estruturados.

Evite registrar:

- senha;
- token;
- conteúdo sensível;
- corpo completo de requisições por padrão.

Crie estrutura preparada para error tracking futuro, mas não é necessário integrar serviço externo agora.

---

# 18. TESTES OBRIGATÓRIOS DESTE BLOCO

Implemente no mínimo testes para:

### API

1. `/health` retorna sucesso.
2. erro desconhecido utiliza contrato global de erro.
3. request possui ID.
4. `/ready` responde corretamente quando banco está disponível.

### Config

5. configuração inválida é rejeitada.

### Frontend

6. aplicação renderiza.
7. página técnica apresenta estado da API.

Quando apropriado, use `fastify.inject()` em testes HTTP.

Não faça testes frágeis dependendo de timeout arbitrário.

---

# 19. QUALIDADE

Configure:

- TypeScript strict;
- ESLint;
- formatter;
- import organization quando apropriado;
- Vitest;
- scripts comuns no root.

Os seguintes comandos devem funcionar a partir da raiz:

pnpm dev
pnpm build
pnpm lint
pnpm typecheck
pnpm test

Adicione também os comandos necessários para banco.

Nenhum desses comandos deve existir apenas nominalmente.

Eles precisam executar de verdade.

---

# 20. CI

Crie GitHub Actions inicialmente para:

1. checkout;
2. instalar Node/pnpm;
3. instalar dependências com lockfile;
4. lint;
5. typecheck;
6. testes;
7. build.

Quando testes necessitarem de PostgreSQL, configure service container apropriado.

Adicione uma verificação básica de segurança/dependências que não seja apenas decorativa.

Não configure deploy de produção ainda.

---

# 21. DOCUMENTAÇÃO

Crie README útil de verdade.

Ele deve conter:

## Pré-requisitos

- Node;
- pnpm;
- Docker.

## Setup

Passos exatos para executar localmente.

## Comandos

Explique:

- instalação;
- banco;
- migration;
- dev;
- testes;
- lint;
- build.

## Arquitetura

Explique brevemente:

- apps;
- packages;
- monólito modular;
- responsabilidade de cada pacote.

## Variáveis de ambiente

Documente cada variável.

## Troubleshooting

Inclua pelo menos:

- PostgreSQL indisponível;
- porta ocupada;
- migration pendente;
- env ausente.

---

# 22. ADRs

Crie pelo menos os seguintes ADRs em `docs/adr`.

### ADR-001 — Modular Monolith

Registrar:

- contexto;
- decisão;
- alternativas;
- consequências.

Decisão:

usar monólito modular no MVP em vez de microserviços.

### ADR-002 — PostgreSQL

Registrar PostgreSQL como fonte transacional principal.

### ADR-003 — Workspace como tenant boundary

Mesmo que o modelo de Workspace seja implementado no próximo bloco, documentar desde já que:

- toda entidade de negócio deverá pertencer a um workspace direta ou inequivocamente;
- queries futuras deverão respeitar o workspace ativo;
- autorização de tenant será validada no servidor.

### ADR-004 — Separação Ticket / TechnicalProblem

Registrar que:

Ticket representa relação de atendimento com cliente.

TechnicalProblem representa problema de engenharia.

A relação futura será muitos-para-muitos.

NÃO implemente os modelos ainda.

Apenas registre a decisão.

---

# 23. REGRAS DE IMPLEMENTAÇÃO

Não faça:

- arquitetura hexagonal excessivamente cerimonial;
- generic repository para tudo;
- base service;
- base controller;
- singleton global desnecessário;
- event bus fictício;
- abstrações sem consumidor;
- microserviços;
- Redux sem necessidade;
- GraphQL;
- Redis;
- filas;
- IA;
- integração WhatsApp;
- integração e-mail;
- portal do cliente;
- billing.

Prefira código explícito.

Abstraia somente quando a duplicação ou fronteira justificar.

---

# 24. NOMENCLATURA

Código:

inglês.

Interface:

português do Brasil.

Exemplos:

`Organization`
`Project`
`Ticket`
`TechnicalProblem`

Na UI:

“Cliente”
“Empreendimento”
“Chamado”
“Problema técnico”

---

# 25. GIT

Prepare `.gitignore`.

Não faça commit de:

- `.env`;
- `node_modules`;
- builds;
- logs;
- credenciais;
- arquivos do banco.

Sugira commits semânticos para esta etapa.

Exemplo:

chore: initialize supporthub monorepo

chore: configure shared typescript and linting

feat(api): add health and readiness endpoints

test(api): cover application health checks

docs: add architectural decision records

Não precisa criar commits reais se o ambiente não permitir Git.

---

# 26. CRITÉRIOS DE ACEITE

Esta etapa só pode ser considerada concluída quando:

- monorepo funcionar;
- frontend iniciar;
- API iniciar;
- PostgreSQL subir via Docker;
- Prisma conectar ao PostgreSQL;
- `/health` funcionar;
- `/ready` verificar banco;
- frontend consultar a API;
- request ID funcionar;
- erro global possuir contrato consistente;
- TypeScript strict estiver ativo;
- lint passar;
- typecheck passar;
- testes passarem;
- build passar;
- CI estiver configurada;
- `.env.example` existir;
- README explicar instalação completa;
- ADRs existirem;
- nenhuma feature prematura do produto tiver sido implementada.

---

# 27. PROCESSO DE EXECUÇÃO

Antes de começar:

1. apresente resumidamente a árvore que será criada;
2. identifique qualquer conflito técnico entre as escolhas;
3. resolva conflitos preservando simplicidade.

Depois implemente efetivamente os arquivos.

Não entregue apenas trechos ilustrativos.

Crie o projeto executável.

Ao terminar:

1. mostre a árvore final relevante;
2. liste os principais arquivos criados;
3. explique as principais decisões;
4. execute ou simule somente quando execução real não for possível;
5. prefira execução real sempre que o ambiente permitir;
6. rode:
   - instalação;
   - lint;
   - typecheck;
   - testes;
   - build;
7. informe quaisquer falhas encontradas;
8. corrija as falhas antes de considerar concluído;
9. mostre os comandos exatos para iniciar o projeto;
10. não avance para autenticação ou domínio de clientes.

---

# 28. REGRA PARA DIVERGÊNCIAS

Se uma dependência ou API tiver mudado e alguma instrução técnica estiver incompatível com a versão estável disponível:

- utilize a API estável atual;
- preserve a intenção arquitetural;
- explique brevemente a divergência;
- não degrade segurança ou tipagem apenas para seguir sintaxe antiga.

---

# 29. RESULTADO ESPERADO

Ao final quero um repositório SupportHub que ainda seja pequeno, mas profissional.

A fundação deve permitir que o próximo bloco implemente:

**Workspace + autenticação + sessão + usuários internos + RBAC + auditoria-base**

sem reorganizar o projeto inteiro.

Pare exatamente nesse ponto.

Não implemente o Prompt 02.