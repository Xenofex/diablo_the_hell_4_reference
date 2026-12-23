import { defineConfig, devices } from '@playwright/test';

const port = 5199;
const origin = `http://127.0.0.1:${port}`;

/**
 * Browser tests use the Google Chrome already installed on the machine
 * (`channel: 'chrome'`). Playwright does not download a browser. Set
 * PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 if an install tries to.
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: {
    ...devices['Desktop Chrome'],
    channel: 'chrome',
    baseURL: origin,
    viewport: { width: 1400, height: 900 },
    headless: true,
  },
  webServer: {
    command: `pnpm exec vite --host 127.0.0.1 --port ${port} --strictPort --bypass-lock`,
    url: origin,
    timeout: 60_000,
    reuseExistingServer: !process.env.CI,
  },
});
