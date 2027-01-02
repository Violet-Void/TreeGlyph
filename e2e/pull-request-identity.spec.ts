import path from 'node:path';
import { chromium, expect, test } from '@playwright/test';

test('soft navigation between identically titled pull requests refreshes the changed files and links', async () => {
  const bundle = path.resolve(__dirname, '../dist/chrome-edge');
  const root = 'https://github.com/acme/demo/pull';
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium', executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: ['--disable-sync', '--disable-background-networking', '--no-proxy-server',
      '--host-resolver-rules=MAP * ~NOTFOUND', '--disable-extensions-except=' + bundle, '--load-extension=' + bundle],
  });
  try {
    await context.route(/^https?:\/\//, route => {
      const u = new URL(route.request().url());
      const pr = /^\/acme\/demo\/pull\/(7|8)(\/files)?$/.exec(u.pathname);
      if (u.origin === 'https://github.com' && pr) {
        const n = pr[1];
        // The host updates its number and emits the settled Turbo event in
        // response to a real link click, without reloading the extension.
        return route.fulfill({ contentType: 'text/html', body: `<!doctype html>
          <meta name="octolytics-dimension-repository_nwo" content="acme/demo"><main>
          <div data-component="TitleArea"><h2 data-component="PH_Title"><a href="#top">Same title</a><span data-number>#${n}</span></h2>
          <h1 data-component="Heading"><span data-component="Text">Same title</span></h1></div>
          <a href="/acme/demo/pull/8" onclick="event.preventDefault();history.pushState(null,'',this.href);
            document.querySelector('[data-number]').textContent='#8';document.dispatchEvent(new Event('turbo:load'))">Next pull request</a>
          ${pr[2] ? `<div id="diff-${n}"><div data-path="change-${n}.ts">Diff ${n}</div></div>` : ''}</main>` });
      }
      if (u.origin !== 'https://api.github.com') return route.abort();
      const api = /^\/repos\/acme\/demo\/pulls\/(7|8)\/(files|comments)$/.exec(u.pathname);
      if (!api) return route.abort();
      return route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: api[2] === 'comments' ? [] : [{
        filename: `change-${api[1]}.ts`, sha: api[1].repeat(40), additions: 1, deletions: 0, changes: 1, status: 'modified',
      }] });
    });
    const page = await context.newPage();
    await page.goto(root + '/7?treeglyph-config-sidebarToggleMode=%22persistent%22&treeglyph-config-intelligentToggle=true');
    const panel = page.locator('#treeglyph-root .treeglyph-side-bar-body-wrapper');
    const badge = panel.locator('a.branch-name');
    const first = panel.locator('a.node-item[title="change-7.ts"]');
    const next = panel.locator('a.node-item[title="change-8.ts"]');
    await expect(first).toBeVisible();
    await expect(badge).toHaveAccessibleName('Same title');
    await expect(badge).toHaveAttribute('title', 'Same title');
    await expect(badge).toHaveAttribute('href', root + '/7');
    await expect(first).toHaveAttribute('href', /\/pull\/7\/files[^#]*#diff-7$/);
    await page.getByRole('link', { name: 'Next pull request' }).click();
    await expect(page).toHaveURL(root + '/8');
    await expect(next).toBeVisible();
    await expect(badge).toHaveAccessibleName('Same title');
    await expect(badge).toHaveAttribute('title', 'Same title');
    await expect(badge).toHaveAttribute('href', root + '/8');
    await expect(first).toHaveCount(0);
    await expect(next).toHaveAttribute('href', root + '/8/files#diff-8');
    await next.getByText('change-8.ts', { exact: true }).click();
    await expect(page).toHaveURL(root + '/8/files#diff-8');
    await expect(page.getByText('Diff 8', { exact: true })).toBeVisible();
  } finally { await context.close(); }
});
