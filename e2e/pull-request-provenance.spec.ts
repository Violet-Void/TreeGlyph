import path from 'node:path';
import { chromium, expect, test } from '@playwright/test';

for (const flow of ['same number in another repository', 'Back before the next poll'] as const) {
  test(`PR navigation provenance: ${flow}`, async ({}, info) => {
    const origin = 'https://github.com';
    const root = origin + '/acme/demo/pull/';
    const bundle = path.resolve(__dirname, '../dist/chrome-edge');
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium', executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
      args: ['--disable-sync', '--disable-background-networking', '--no-proxy-server',
        '--host-resolver-rules=MAP * ~NOTFOUND', '--disable-extensions-except=' + bundle, '--load-extension=' + bundle],
    });
    const requested: { file: string; at: number }[] = [];
    try {
      await context.route(/^https?:\/\//, route => {
        const u = new URL(route.request().url());
        const match = /^\/acme\/(demo|other)\/pull\/(6|7|8)(\/files)?$/.exec(u.pathname);
        if (u.origin === origin && match) {
          const [, repo, n, files] = match;
          const file = `${repo}-${n}.ts`;
          if (files) return route.fulfill({ contentType: 'text/html', body: `<div id="diff-${repo}-${n}"><div data-path="${file}">Diff</div></div>` });
          const heading = (r: string, id: string) => `<h1 class="gh-header-title"><bdi class="js-issue-title markdown-title">${r} title ${id}</bdi><span>#${id}</span></h1>`;
          // Simulate head-first Turbo rendering: source and target have the
          // same PR number, but initially only the document HEAD changes repo.
          const cross = `<a href="/acme/other/pull/7" onclick="event.preventDefault();history.pushState(null,'',this.href);
              document.querySelector('meta[name=octolytics-dimension-repository_nwo]').content='acme/other'">Switch repository</a>
            <a href="#review">Jump within page</a><a href="/acme/other/pull/7?loaded=1" onclick="event.preventDefault();history.pushState(null,'',this.href);
              review.replaceChildren(document.querySelector('#target').content.cloneNode(true))">Show target review</a>
            <template id="target"><div class="repohead"><span itemprop="author"><a rel="author">acme</a></span><span itemprop="name"><a href="/acme/other">other</a></span></div>${heading('other', '7')}</template>`;
          const back = `<a href="${root}7" onclick="go(event,this,false)">Prime poll</a><a href="${root}8" onclick="go(event,this,true)">Settled visit</a>
            <template id="pr7">${heading('demo', '7')}</template><template id="pr8">${heading('demo', '8')}</template>
            <script>function render(){review.replaceChildren(document.querySelector('#pr'+location.pathname.split('/')[4]).content.cloneNode(true))}
            function go(e,a,settled){e.preventDefault();history.pushState(null,'',a.href);render();if(settled)document.dispatchEvent(new Event('turbo:load'))}
            addEventListener('popstate',render)</script>`;
          return route.fulfill({ contentType: 'text/html', body: `<!doctype html><meta name="octolytics-dimension-repository_nwo" content="acme/${repo}">
            <main><section id="review">${heading(repo, n)}</section>${flow === 'Back before the next poll' ? back : cross}</main>` });
        }
        const api = /^\/repos\/acme\/(demo|other)\/pulls\/(6|7|8)\/(files|comments)$/.exec(u.pathname);
        if (u.origin !== 'https://api.github.com' || !api) return route.abort();
        const file = `${api[1]}-${api[2]}.ts`;
        if (api[3] === 'files') requested.push({ file, at: Date.now() });
        return route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: api[3] === 'comments' ? [] : [{
          filename: file, sha: api[2].repeat(40), additions: 1, deletions: 0, changes: 1, status: 'modified',
        }] });
      });
      const page = await context.newPage();
      const cross = flow === 'same number in another repository';
      await page.goto(root + (cross ? '7' : '6') + '?treeglyph-config-sidebarToggleMode=%22persistent%22&treeglyph-config-intelligentToggle=true');
      const panel = page.locator('#treeglyph-root');
      const row = (file: string) => panel.locator(`a.node-item[title="${file}"]`);
      const badge = panel.locator('a.branch-name');
      await expect(row(cross ? 'demo-7.ts' : 'demo-6.ts')).toBeVisible();
      if (cross) {
        await page.getByRole('link', { name: 'Switch repository' }).click();
        await expect(row('other-7.ts')).toHaveAttribute('href', origin + '/acme/other/pull/7/files#diff-other-7');
        await expect(badge).toHaveAttribute('href', origin + '/acme/other/pull/7');
        await expect(badge).toHaveText('#7');
        await page.getByRole('link', { name: 'Jump within page' }).click();
        await page.waitForTimeout(600); // the URL poll re-observes the same unconfirmed body
        await expect(badge).toHaveText('#7');
        await page.getByRole('link', { name: 'Show target review' }).click();
        await expect(badge).toHaveText('other title 7');
      } else {
        // PR 7's first API request synchronizes us with a real 500ms URL
        // poll. React must render PR 8 before we actually traverse Back.
        await page.getByRole('link', { name: 'Prime poll' }).click();
        await page.waitForFunction(() => !!document.querySelector('#treeglyph-root a.node-item[title="demo-7.ts"]'));
        const primed = requested.find(r => r.file === 'demo-7.ts');
        if (!primed) throw new Error('PR 7 did not request its files at the priming URL poll');
        await page.getByRole('link', { name: 'Settled visit' }).click();
        await page.waitForFunction(() => !!document.querySelector('#treeglyph-root a.node-item[title="demo-8.ts"]'));
        await page.goBack();
        await expect(page).toHaveURL(root + '7');
        const elapsed = Date.now() - primed.at;
        await info.attach('milliseconds-from-PR7-poll-to-return', { body: String(elapsed), contentType: 'text/plain' });
        expect(elapsed).toBeLessThan(450); // no intervening interval tick
        await expect(row('demo-7.ts')).toHaveAttribute('href', root + '7/files#diff-demo-7');
        await expect(row('demo-8.ts')).toHaveCount(0);
        await expect(badge).toHaveText('demo title 7');
      }
    } finally { await context.close(); }
  });
}
