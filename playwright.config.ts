import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests/browser',
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL: 'http://127.0.0.1:5174',
    viewport: { width: 1440, height: 960 },
    headless: true,
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'pnpm exec tsx server/index.ts',
      url: 'http://127.0.0.1:3002/api/health',
      env: {
        PORT: '3002',
        DATA_DIR: `./test-results/mailbox-${Date.now()}`,
        APP_ORIGIN: 'http://127.0.0.1:5174',
        GOOGLE_CLIENT_ID: '',
        GOOGLE_CLIENT_SECRET: '',
        OPENROUTER_API_KEY: '',
      },
      reuseExistingServer: false,
    },
    {
      command: 'pnpm exec vite --host 127.0.0.1 --port 5174',
      url: 'http://127.0.0.1:5174',
      env: { API_TARGET: 'http://127.0.0.1:3002' },
      reuseExistingServer: false,
    },
  ],
});
