import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: './e2e',
  workers: 1,
  timeout: 40000,
  webServer: {
    command:
      'npm run ' +
      (process.env.RECORDIUM_DEV ? 'dev' : 'preview') +
      ' -- --host 127.0.0.1 --port 4318 --strictPort',
    url: 'http://127.0.0.1:4318',
    reuseExistingServer: false,
  },
  use: {
    baseURL: 'http://127.0.0.1:4318/',
    channel: 'chromium',
    launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
    viewport: { width: 1440, height: 900 },
    screenshot: 'only-on-failure',
  },
})
