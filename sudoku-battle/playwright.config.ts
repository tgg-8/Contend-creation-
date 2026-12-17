import { defineConfig } from '@playwright/test';
import { existsSync } from 'node:fs';

// In der Cloud-Testumgebung liegt Chromium hier; lokal nimmt Playwright seinen eigenen Browser.
const preinstalled = '/opt/pw-browsers/chromium';
// E2E_BASE_URL=https://… testet die veröffentlichte App statt eines lokalen Servers.
const live = process.env.E2E_BASE_URL;
const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;

export default defineConfig({
  testDir: 'e2e',
  timeout: 120_000,
  workers: 1,
  use: {
    baseURL: live ?? 'http://localhost:8788',
    ignoreHTTPSErrors: !!live,
    actionTimeout: 10_000,
    launchOptions: {
      ...(existsSync(preinstalled) ? { executablePath: preinstalled } : {}),
      ...(live && proxy ? { proxy: { server: proxy } } : {}),
    },
  },
  webServer: live ? undefined : {
    command: 'npx vite build && npx wrangler dev --port 8788',
    url: 'http://localhost:8788',
    timeout: 120_000,
    reuseExistingServer: false,
    env: { WRANGLER_SEND_METRICS: 'false' },
  },
});
