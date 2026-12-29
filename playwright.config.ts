import { defineConfig } from '@playwright/test';
import path from 'path';

export default defineConfig({
  testDir: './e2e',
  testIgnore: process.env.TREEGLYPH_LIVE_E2E === '1' ? [] : ['**/github.spec.ts'],
  timeout: 60000,
  retries: 1,
  reporter: [['html', { open: 'never' }]],
  projects: [
    {
      name: 'chromium',
      use: {
        viewport: { width: 1280, height: 800 },
        trace: 'on-first-retry',
        launchOptions: {
          executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
          args: [
            `--disable-extensions-except=${path.resolve(__dirname, 'dist/chrome-edge')}`,
            `--load-extension=${path.resolve(__dirname, 'dist/chrome-edge')}`,
            '--no-first-run',
            '--disable-sync',
            '--disable-background-networking',
            ...(process.env.TREEGLYPH_LIVE_E2E === '1' ? [] : ['--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND']),
            '--disable-gpu',
          ],
        },
      },
    },
  ],
});
