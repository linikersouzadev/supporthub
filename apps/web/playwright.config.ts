import { defineConfig, devices } from '@playwright/test';
import { assertTestDatabaseUrl } from '@supporthub/db';

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
if (!testDatabaseUrl) throw new Error('Defina TEST_DATABASE_URL para executar o Playwright.');
assertTestDatabaseUrl(testDatabaseUrl);
const testStorage = Object.fromEntries(
  [
    'ENDPOINT',
    'PUBLIC_ENDPOINT',
    'REGION',
    'BUCKET',
    'ACCESS_KEY_ID',
    'SECRET_ACCESS_KEY',
    'FORCE_PATH_STYLE',
    'SESSION_TOKEN',
  ].map((key) => [`S3_${key}`, process.env[`TEST_S3_${key}`] ?? '']),
);
for (const key of ['ENDPOINT', 'BUCKET', 'ACCESS_KEY_ID', 'SECRET_ACCESS_KEY'])
  if (!testStorage[`S3_${key}`])
    throw new Error(`Defina TEST_S3_${key}; Playwright nunca usa storage de desenvolvimento.`);
if (!/^supporthub-test(?:-[a-z0-9-]+)?$/.test(testStorage.S3_BUCKET!))
  throw new Error('Use um bucket de testes dedicado.');
testStorage.S3_PUBLIC_ENDPOINT ||= testStorage.S3_ENDPOINT!;
testStorage.S3_REGION ||= 'garage';
testStorage.S3_FORCE_PATH_STYLE ||= 'true';
// Do not pass a blank optional session token to Zod or allow dotenv to load the development one.

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: 'http://localhost:4173',
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: [
    {
      command: 'pnpm --filter @supporthub/api start',
      url: 'http://localhost:3333/ready',
      reuseExistingServer: false,
      timeout: 30_000,
      env: {
        ...testStorage,
        ATTACHMENTS_ENABLED: 'true',
        DATABASE_URL: testDatabaseUrl,
        TEST_DATABASE_URL: testDatabaseUrl,
        NODE_ENV: 'test',
        HOST: '127.0.0.1',
        PORT: '3333',
        LOGIN_RATE_LIMIT_MAX: '100',
        WEB_ORIGIN: 'http://localhost:4173',
        APP_URL: 'http://localhost:4173',
      },
    },
    {
      command: 'pnpm --filter @supporthub/web preview --host 127.0.0.1 --port 4173',
      url: 'http://localhost:4173',
      reuseExistingServer: false,
      timeout: 30_000,
    },
  ],
});
