import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './tests/training',
  outputDir: './test-results/training-recordings',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list'], ['html', { outputFolder: 'playwright-report-training', open: 'never' }]],
  timeout: 90_000,
  expect: {
    timeout: 15_000,
  },
  use: {
    ...devices['Desktop Chrome'],
    baseURL: 'http://localhost:3000',
    viewport: { width: 1440, height: 900 },
    video: {
      mode: 'on',
      size: { width: 1440, height: 900 },
    },
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'training-chromium',
      use: {
        ...devices['Desktop Chrome'],
        launchOptions: { slowMo: 120 },
      },
    },
  ],
})
