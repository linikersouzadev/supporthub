import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

const envPath = fileURLToPath(new URL('../.env', import.meta.url));
let source = existsSync(envPath)
  ? readFileSync(envPath, 'utf8')
  : readFileSync(new URL('../.env.example', import.meta.url), 'utf8');
const existing = parseEnv(source);
const defaults = {
  ATTACHMENTS_ENABLED: 'true',
  S3_ENDPOINT: 'http://localhost:3900',
  S3_PUBLIC_ENDPOINT: 'http://localhost:3900',
  S3_REGION: 'garage',
  S3_BUCKET: 'supporthub-dev',
  S3_FORCE_PATH_STYLE: 'true',
  S3_ACCESS_KEY_ID: `GK${randomBytes(16).toString('hex')}`,
  S3_SECRET_ACCESS_KEY: randomBytes(32).toString('hex'),
  GARAGE_RPC_SECRET: randomBytes(32).toString('hex'),
  TEST_S3_ENDPOINT: 'http://localhost:3904',
  TEST_S3_PUBLIC_ENDPOINT: 'http://localhost:3904',
  TEST_S3_REGION: 'garage',
  TEST_S3_BUCKET: 'supporthub-test',
  TEST_S3_FORCE_PATH_STYLE: 'true',
  TEST_S3_ACCESS_KEY_ID: `GK${randomBytes(16).toString('hex')}`,
  TEST_S3_SECRET_ACCESS_KEY: randomBytes(32).toString('hex'),
  GARAGE_TEST_RPC_SECRET: randomBytes(32).toString('hex'),
  TEST_DATABASE_URL:
    'postgresql://supporthub:supporthub@localhost:5432/supporthub_test?schema=public',
};
let updated = 0;
for (const [key, value] of Object.entries(defaults)) {
  if (existing[key]) continue;
  const line = `${key}=${value}`;
  const pattern = new RegExp(`^${key}=.*$`, 'm');
  source = pattern.test(source) ? source.replace(pattern, line) : `${source.trimEnd()}\n${line}\n`;
  updated++;
}
writeFileSync(envPath, source, { mode: 0o600 });
console.log(
  `Configuração local de storage preparada (${updated} campos preenchidos). Valores existentes preservados.`,
);
console.log(
  'Suba postgres, storage e storage-test com Docker Compose. Guarde seu .env fora do Git.',
);
