import { defineConfig } from '@playwright/test';

const requested = process.env.PG_BROWSER;
const browserName = requested === 'firefox' ? 'firefox' : 'chromium';
const channel = requested === 'chrome' || requested === 'msedge' ? requested : undefined;

export default defineConfig({
  testDir: __dirname,
  testMatch: /(?:local|extension)-harness\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  reporter: [['list']],
  use: {
    browserName,
    ...(channel ? { channel } : {}),
    headless: true,
    viewport: { width: 1200, height: 800 },
    trace: 'off',
    screenshot: 'only-on-failure',
  },
});
