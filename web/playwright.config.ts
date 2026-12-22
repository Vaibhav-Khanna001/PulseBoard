import { defineConfig, devices } from '@playwright/test'

/**
 * Browser tests against a running PulseBoard: the Docker stack in CI
 * (docker compose up, http://localhost:8080) or any deployment.
 *   E2E_BASE_URL=http://localhost:8080 E2E_ADMIN_PASSWORD=... npx playwright test
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 20_000 },
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:8080',
    trace: 'retain-on-failure',
    // PW_CHANNEL=chrome uses an installed Chrome instead of Playwright's Chromium.
    ...(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}),
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone', use: { ...devices['Pixel 7'] }, testMatch: /visitor\.spec\.ts/ },
  ],
})
