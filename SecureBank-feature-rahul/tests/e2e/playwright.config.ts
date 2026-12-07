import { defineConfig } from '@playwright/test';
import fs from 'node:fs';

const systemChromium = '/usr/bin/chromium';

export default defineConfig({
  testDir: '.',
  timeout: 30000,
  use: {
    baseURL: process.env.E2E_BASE_URL || 'http://localhost:8080',
    headless: true,
    launchOptions: fs.existsSync(systemChromium)
      ? { executablePath: systemChromium, args: ['--no-sandbox'] }
      : {},
  },
});
