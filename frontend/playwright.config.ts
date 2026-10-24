import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './tests/browser',
  outputDir: './test-results/e2e',
  fullyParallel: true,
  use: { baseURL: 'http://127.0.0.1:4173', trace: 'retain-on-failure', channel: 'chrome' },
  projects: [
    { name: 'desktop', testIgnore: ['**/backend-mode.spec.ts', '**/api.spec.ts'], use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 1000 } } },
    { name: 'mobile', testIgnore: ['**/backend-mode.spec.ts', '**/api.spec.ts'], use: { ...devices['iPhone 13'], defaultBrowserType: 'chromium' } },
    { name: 'backend-mode', testMatch: ['**/backend-mode.spec.ts', '**/api.spec.ts'], use: { ...devices['Desktop Chrome'], baseURL: 'http://127.0.0.1:4174' } },
  ],
  webServer: [{
    command: 'npm run dev -- --host 127.0.0.1 --port 4173 --strictPort',
    url: 'http://127.0.0.1:4173', reuseExistingServer: !process.env.CI,
    env: { VITE_USE_MOCK_API: 'true' },
  }, {
    command: 'npm run dev -- --host 127.0.0.1 --port 4174 --strictPort',
    url: 'http://127.0.0.1:4174', reuseExistingServer: !process.env.CI,
    env: { VITE_USE_MOCK_API: 'false', VITE_API_BASE_URL: '/api' },
  }],
})
