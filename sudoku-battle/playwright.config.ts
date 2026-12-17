import { defineConfig } from '@playwright/test';
import { existsSync } from 'node:fs';

// In der Cloud-Testumgebung liegt Chromium hier; lokal nimmt Playwright seinen eigenen Browser.
const preinstalled = '/opt/pw-browsers/chromium';

export default defineConfig({
  testDir: 'e2e',
  timeout: 120_000,
  workers: 1,
  use: {
    baseURL: 'http://localhost:8788',
    actionTimeout: 10_000,
    launchOptions: existsSync(preinstalled) ? { executablePath: preinstalled } : {},
  },
  webServer: {
    command: 'npx vite build && npx wrangler dev --port 8788',
    url: 'http://localhost:8788',
    timeout: 120_000,
    reuseExistingServer: false,
    env: { WRANGLER_SEND_METRICS: 'false' },
  },
});
