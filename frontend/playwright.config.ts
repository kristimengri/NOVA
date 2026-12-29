import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 120_000,
  expect: { timeout: 12_000 },
  workers: 1,
  use: {
    baseURL: process.env['BASE_URL'] ?? 'http://localhost:4200',
    browserName: 'chromium',
    launchOptions: {
      executablePath:
        process.env['PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH'] ||
        process.env['CHROME_PATH'] ||
        undefined,
    },
  },
});
