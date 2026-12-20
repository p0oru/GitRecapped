import { defineConfig, devices } from '@playwright/test'

const baseURL = process.env.GITRECAPPED_TEST_URL ?? 'http://127.0.0.1:5173/'
const externalServer = Boolean(process.env.GITRECAPPED_TEST_URL)

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  workers: process.env.CI ? 2 : 3,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL,
    reducedMotion: 'reduce',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'], viewport: { width: 1280, height: 800 } } },
    { name: 'webkit', use: { ...devices['Desktop Safari'], viewport: { width: 1280, height: 800 } } },
    { name: 'mobile', use: { ...devices['Pixel 7'], viewport: { width: 360, height: 800 } } },
  ],
  webServer: externalServer ? undefined : {
    command: 'npm run dev -- --host 127.0.0.1 --port 5173 --strictPort --bypass-lock',
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    env: { VITE_API_BASE: 'https://gitrecapped-fixture.test' },
  },
})
