import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

const root = fileURLToPath(new URL('../', import.meta.url));
const local = parseEnv(await readFile(new URL('../.env', import.meta.url), 'utf8').catch(() => ''));
const env = { ...local, ...process.env };
if (!env.TEST_DATABASE_URL)
  throw new Error('Defina TEST_DATABASE_URL; não há fallback para desenvolvimento.');
const url = new URL(env.TEST_DATABASE_URL);
if (
  !['postgresql:', 'postgres:'].includes(url.protocol) ||
  !/^[a-z0-9_-]+_test(?:_[a-z0-9_-]+)?$/i.test(decodeURIComponent(url.pathname.slice(1)))
)
  throw new Error('Use um banco dedicado com nome terminado em _test.');
for (const key of ['ENDPOINT', 'BUCKET', 'ACCESS_KEY_ID', 'SECRET_ACCESS_KEY'])
  if (!env[`TEST_S3_${key}`]) throw new Error(`Defina TEST_S3_${key}.`);
if (!/^supporthub-test(?:-[a-z0-9-]+)?$/.test(env.TEST_S3_BUCKET))
  throw new Error('Use bucket supporthub-test dedicado.');
env.DATABASE_URL = env.TEST_DATABASE_URL;
env.NODE_ENV = 'test';
env.ATTACHMENTS_ENABLED = 'true';
for (const key of [
  'ENDPOINT',
  'PUBLIC_ENDPOINT',
  'REGION',
  'BUCKET',
  'ACCESS_KEY_ID',
  'SECRET_ACCESS_KEY',
  'FORCE_PATH_STYLE',
  'SESSION_TOKEN',
]) {
  delete env[`S3_${key}`];
  env[`S3_${key}`] = env[`TEST_S3_${key}`] ?? '';
}
env.S3_PUBLIC_ENDPOINT ||= env.S3_ENDPOINT;
env.S3_REGION ||= 'garage';
env.S3_FORCE_PATH_STYLE ||= 'true';
env.E2E_ADMIN_EMAIL = 'block6-admin-e2e@example.test';
env.E2E_ADMIN_PASSWORD = randomUUID();
env.E2E_ANALYST_EMAIL = 'block6-analyst-e2e@example.test';
env.E2E_ANALYST_PASSWORD = randomUUID();
env.REQUIRE_ATTACHMENT_INTEGRATION = 'true';
const flags = process.argv.slice(2);
if (flags.some((x) => !['--e2e', '--integration'].includes(x)))
  throw new Error('Use --e2e para incluir Playwright ou --integration para apenas os testes.');
async function pnpm(args) {
  console.log(`> pnpm ${args.join(' ')}`);
  // Arguments are from the fixed command list below; no credentials are interpolated into a shell.
  const child =
    process.platform === 'win32'
      ? spawn('cmd.exe', ['/d', '/s', '/c', `pnpm ${args.join(' ')}`], {
          cwd: root,
          env,
          stdio: 'inherit',
        })
      : spawn('pnpm', args, { cwd: root, env, stdio: 'inherit' });
  const code = await new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('exit', resolve);
  });
  if (code !== 0) throw new Error(`Falha em pnpm ${args.join(' ')} (${code}).`);
}
await pnpm(['build:packages']);
await pnpm(['--filter', '@supporthub/api', 'storage:check', '--test']);
await pnpm(['db:migrate:deploy']);
if (!flags.includes('--integration')) {
  await pnpm(['lint']);
  await pnpm(['typecheck']);
}
await pnpm(['test']);
if (!flags.includes('--integration') || flags.includes('--e2e')) {
  await pnpm(['build']);
  await pnpm(['security:secrets']);
}
if (flags.includes('--e2e')) {
  await pnpm(['test:e2e:prepare']);
  await pnpm(['--filter', '@supporthub/web', 'exec', 'playwright', 'install', 'chromium']);
  await pnpm(['test:e2e']);
}
console.log('Validações solicitadas concluídas. O ambiente do terminal chamador foi preservado.');
