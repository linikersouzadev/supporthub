# ADR-012 — Armazenamento privado de anexos

Status: implementado; validação no provedor real é gate de aceite.
Data: 2026-09-24.

## Contexto

O Documento Mestre exige object storage compatível com S3, isolamento por Workspace, validação de arquivos e downloads autorizados. Os limites de formato, tamanho e validade são decisões do Prompt 06, não citações literais do documento.

## Decisão

Os bytes ficam em bucket privado. PostgreSQL armazena metadados, SHA-256 real e uma chave opaca gerada pelo servidor. DTOs nunca expõem a chave ou o bucket. O navegador envia multipart pela API; somente downloads confirmados recebem URL GET temporária, emitida a pedido após autorização atual. O prazo é 60 segundos, com `Content-Disposition: attachment`, MIME validado e `Cache-Control: private, no-store`.

O ambiente local usa `dxflrs/garage:v2.3.0`, com serviços `storage` e `storage-test`, volumes, chaves e buckets separados. Apenas as portas S3 locais 3900/3904 são expostas, em 127.0.0.1. A configuração habilita exclusivamente a API S3; não habilita hospedagem de bucket como site. O modo automático cria uma chave e um bucket via variáveis locais. `pnpm storage:configure` gera segredos aleatórios nos campos vazios do `.env`, preservando os valores existentes.

O adaptador `S3Storage` implementa somente PUT, HEAD de bucket/objeto, DELETE e assinatura de GET. Usa `fetch`, SHA-256 e HMAC do Node/OpenSSL. Não adiciona dependências nem altera o lockfile. O cálculo SigV4 tem teste contra vetor publicado pela AWS; o gate com o provedor real verifica bytes, privacidade, assinatura alterada e expiração. A escolha de um adaptador pequeno exige manter esses testes. Descoberta automática de credenciais, upload multipart S3, retries transparentes e demais recursos do SDK não estão implementados.

Para receber arquivos, o parser multipart nativo do Node é executado depois de autenticação, origem e reserva. Fastify limita o corpo a 10 MiB + 16 KiB; há até quatro uploads admitidos por processo, até dois no compositor. O parser aceita exatamente um arquivo, sem campos adicionais. A memória é limitada por esses tetos, mas há cópias do buffer durante a validação; não é streaming direto para o bucket. Requisições têm prazo de 120 segundos, chamadas S3 de 20 segundos e reservas de dez minutos. Escalar arquivos maiores exige rever esse desenho.

## Operação e limites

- HTTP só é aceito para endpoints locais explícitos; em produção exige-se HTTPS.
- `S3_PUBLIC_ENDPOINT` precisa ser alcançável pelo navegador; não reescreva o host de uma URL já assinada.
- Não se concede ACL pública e não se configura expiração por prefixo no storage.
- Uma URL já emitida é uma capacidade temporária: retirar acesso bloqueia novas emissões, mas não revoga retroativamente aquela URL. A validade também não interrompe uma transferência já iniciada.
- O registro de auditoria significa **URL emitida**, não transferência concluída.
- Validação de assinatura/extensão não é antivírus nem decodificação completa da imagem/PDF. Não há selo de segurança ou preview executável.
- Os limites de tentativas e concorrência são por processo, coerentes com o monólito atual. Várias réplicas exigem coordenação distribuída desses limites. A quota de pendências permanece no banco, sob lock.
- Garage de nó único serve ao ambiente local/CI, sem redundância de produção. Backup, retenção de evidências confirmadas e implantação redundante precisam de decisões operacionais próprias.
- Trocar bucket/credenciais não migra objetos antigos. Não altere a configuração de um volume já provisionado sem procedimento de migração/rotação do provedor.

## Evidência e referências

A documentação oficial confirma a imagem e as opções utilizadas; o pull/boot desta imagem não foi executado no ambiente de entrega, que não dispõe de Docker. O gate no Docker continua obrigatório. Não atribuir compatibilidade validada apenas à documentação.

- Garage: https://garagehq.deuxfleurs.fr/documentation/quick-start/
- Compatibilidade: https://garagehq.deuxfleurs.fr/documentation/reference-manual/s3-compatibility/
- SigV4 e vetor de teste: https://docs.aws.amazon.com/AmazonS3/latest/developerguide/sigv4-query-string-auth.html
- Uploads: https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html
