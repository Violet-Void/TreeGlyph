import path from 'node:path';
import { chromium, expect, test } from '@playwright/test';

test('only report missing repository identity after the URL fallback also fails', async () => {
  const bundle = path.resolve(__dirname, '../dist/chrome-edge');
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: ['--disable-sync', '--disable-background-networking', '--no-proxy-server',
      '--host-resolver-rules=MAP * ~NOTFOUND', '--disable-extensions-except=' + bundle, '--load-extension=' + bundle],
  });
  const doc = '<!doctype html><meta name="octolytics-dimension-repository_nwo" content="acme/demo">' +
    '<main><button id="branch-picker-repos-header-ref-selector">main</button></main>';
  try {
    await context.route(/^https?:\/\//, route => {
      const u = new URL(route.request().url());
      if (u.origin === 'https://github.com') return route.fulfill({ contentType: 'text/html', body: doc });
      if (u.origin === 'https://api.github.com' && u.pathname === '/repos/acme/demo') {
        // biome-ignore lint/style/useNamingConvention: the fixture mirrors GitHub’s API.
        return route.fulfill({ json: { default_branch: 'main' }, headers: { 'access-control-allow-origin': '*' } });
      }
      if (u.origin === 'https://api.github.com' && u.pathname === '/repos/acme/demo/git/trees/main') {
        return route.fulfill({ json: { sha: '0'.repeat(40),
          tree: [{ path: 'README.md', mode: '100644', type: 'blob', sha: '1'.repeat(40) }], truncated: false },
          headers: { 'access-control-allow-origin': '*' } });
      }
      return route.abort();
    });
    const page = await context.newPage();
    const warnings: string[] = [];
    // Extension content scripts log from a different execution world. Listen
    // to the actual DevTools event rather than replacing the page's console.
    const session = await context.newCDPSession(page);
    await session.send('Runtime.enable');
    session.on('Runtime.consoleAPICalled', event => {
      if (event.type === 'warning' && event.args[0]?.value === '[TreeGlyph]')
        warnings.push(String(event.args[1]?.value));
    });
    const message = 'Cannot resolve repository metadata from DOM or URL';
    // Negative control: detected repo markup, but neither a DOM identity
    // nor a usable repo name in the path. Do not lose the diagnostic.
    await page.goto('https://github.com/acme');
    await expect.poll(() => warnings).toContain(message);
    warnings.length = 0;
    await page.goto('https://github.com/acme/demo/releases?treeglyph-config-sidebarToggleMode=%22persistent%22&treeglyph-config-intelligentToggle=true');
    await expect(page.locator('#treeglyph-root a.node-item[title="README.md"]')).toBeVisible();
    expect(warnings).not.toContain(message);
  } finally { await context.close(); }
});
