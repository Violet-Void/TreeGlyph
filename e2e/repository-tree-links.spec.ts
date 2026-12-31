import path from 'node:path';
import { chromium, expect, test } from '@playwright/test';

test('repository links preserve file spelling in navigation, raw content, and copied permalinks', async () => {
  const bundle = path.resolve(__dirname, '../dist/chrome-edge');
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: ['--disable-extensions-except=' + bundle, '--load-extension=' + bundle,
      '--disable-sync', '--disable-background-networking', '--no-proxy-server',
      '--host-resolver-rules=MAP * ~NOTFOUND'],
  });
  const repo = 'https://github.com/acme/demo';
  const branch = 'feat/sidebar';
  const treeSha = 'a'.repeat(40);
  const name = 'Résumé #?%2F.ts';
  const encoded = 'R%C3%A9sum%C3%A9%20%23%3F%252F.ts';
  const file = `${repo}/blob/${branch}/${encoded}`;
  const raw = `${repo}/raw/${branch}/${encoded}`;
  try {
    await context.route(/^https?:\/\//, route => {
      const url = new URL(route.request().url());
      if (url.origin === 'https://github.com' && url.pathname === '/acme/demo/tree/' + branch)
        return route.fulfill({ contentType: 'text/html', body: `<!doctype html><meta name="octolytics-dimension-repository_nwo" content="acme/demo"><div data-turbo-body><main><span itemprop="author"><a rel="author">acme</a></span><strong itemprop="name"><a href="/acme/demo">demo</a></strong><button id="branch-picker-repos-header-ref-selector"><span>${branch}</span></button></main></div>` });
      if (url.href === raw)
        return route.fulfill({ contentType: 'text/html', body: '<pre>Raw fixture</pre>' });
      if (url.href === file)
        return route.fulfill({ contentType: 'text/html', body: '<pre>File fixture</pre><textarea aria-label="Paste link"></textarea>' });
      if (url.origin === 'https://api.github.com') {
        const json = (body: object) => route.fulfill({
          contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body),
        });
        if (url.pathname === '/repos/acme/demo')
          // biome-ignore lint/style/useNamingConvention: exact GitHub response key.
          return json({ default_branch: branch });
        if (url.pathname === '/repos/acme/demo/git/trees/' + branch)
          return json({ sha: treeSha, truncated: false, tree: [{
            path: name, mode: '100644', type: 'blob', sha: 'b'.repeat(40), url: 'https://api.github.com/git/blob',
          }] });
      }
      return route.abort();
    });
    await (context.serviceWorkers()[0] || context.waitForEvent('serviceworker'));
    const page = await context.newPage();
    await page.goto(`${repo}/tree/${branch}?treeglyph-config-sidebarToggleMode=%22persistent%22&treeglyph-config-intelligentToggle=true&treeglyph-config-deferToNativeFileTree=false`);
    const row = page.locator('#treeglyph-root a.node-item').filter({ hasText: name });
    await expect(row).toHaveAttribute('href', file);
    await expect(row.locator('img[data-treeglyph-material-icon]')).toBeVisible();
    await row.hover();
    await row.getByRole('button', { name: 'More actions' }).click();
    await page.getByText('Copy permalink', { exact: true }).click();
    const rawAction = page.getByText('Open raw content', { exact: true });
    const rawPagePromise = context.waitForEvent('page');
    await rawAction.click();
    const rawPage = await rawPagePromise;
    await expect(rawPage).toHaveURL(raw);
    await expect(rawPage.getByText('Raw fixture')).toBeVisible();
    await rawPage.close();
    await row.locator('.node-item-label').click();
    await expect(page).toHaveURL(file);
    await expect(page.getByText('File fixture')).toBeVisible();
    const pasteTarget = page.getByRole('textbox', { name: 'Paste link' });
    await pasteTarget.press('ControlOrMeta+v');
    await expect(pasteTarget).toHaveValue(`${repo}/blob/${treeSha}/${encoded}`);
  } finally {
    await context.close();
  }
});
