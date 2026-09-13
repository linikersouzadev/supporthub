import { defineConfig, devices } from '@playwright/test';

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
      url: 'http://localhost:3333/health',
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
      env: {
        WEB_ORIGIN: 'http://localhost:4173',
        APP_URL: 'http://localhost:4173',
      },
    },
    {
      command: 'pnpm --filter @supporthub/web preview --host 127.0.0.1 --port 4173',
      url: 'http://localhost:4173',
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
    },
  ],
});
