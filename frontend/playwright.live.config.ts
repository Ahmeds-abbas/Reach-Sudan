import { defineConfig, devices } from '@playwright/test'

// Explicit integration suite: uses the already-running frontend and real backend.
export default defineConfig({
  testDir: './tests/live',
  outputDir: './test-results/live',
  workers: 1,
  timeout: 60000,
  use: {
    baseURL: process.env.LIVE_FRONTEND_URL ?? 'http://localhost:5174',
    channel: 'chrome',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'live-desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 } },
    { name: 'live-mobile', use: { ...devices['iPhone 13'], defaultBrowserType: 'chromium', deviceScaleFactor: 1 } },
  ],
})
