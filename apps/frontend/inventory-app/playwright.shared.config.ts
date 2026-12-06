import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  outputDir: 'test-results-shared',
  testDir: './e2e-shared',
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  use: { baseURL: 'http://127.0.0.1:4176', trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'node scripts/serve-shared.mjs',
    url: 'http://127.0.0.1:4176/inventario/',
    reuseExistingServer: false,
  },
});
