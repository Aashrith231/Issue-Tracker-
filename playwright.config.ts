import { defineConfig } from '@playwright/test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
export default defineConfig({
  testDir: 'test',
  testMatch: '**/*.spec.ts',
  workers: 1,
  timeout: 20000,
  use: {
    baseURL: 'http://127.0.0.1:4191',
    channel: process.env.BROWSER_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined),
    screenshot: 'only-on-failure',
    viewport: { width: 1366, height: 900 },
  },
  webServer: [
    {
      command: 'node dist/server/index.js',
      url: 'http://127.0.0.1:4191/api/state',
      reuseExistingServer: false,
      env: {
        PORT: '4191',
        HOST: '127.0.0.1',
        DATA_DIR: mkdtempSync(join(tmpdir(), 'issueradar-ui-')),
        GITHUB_TOKEN: '',
        WEBHOOK_URL: '',
        ALLOW_CLONE: '0',
        APP_PASSWORD: '',
        PUBLIC_HOST: '',
      },
    },
    {
      command: 'node --import tsx test/fixture-server.ts',
      url: 'http://127.0.0.1:4192/api/health',
      reuseExistingServer: false,
    },
  ],
})
