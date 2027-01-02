import path from 'node:path';
import { chromium, expect, test } from '@playwright/test';

for (const view of ['files', 'conversation'] as const) {
  test(`URL-first PR navigation uses settled ${view} data, not the previous PR's DOM`, async ({}, info) => {
    const root = 'https://github.com/acme/demo/pull';
    const target = root + '/8' + (view === 'files' ? '/files' : '');
    const name = view === 'files' ? 'change-8.ts' : 'extra-page/last.ts';
    const diff = `<div id="diff-eight"><div data-path="${name}">Target diff</div><input type="checkbox" name="viewed" checked></div>`;
    const bundle = path.resolve(__dirname, '../dist/chrome-edge');
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium', executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
      args: ['--disable-sync', '--disable-background-networking', '--no-proxy-server',
        '--host-resolver-rules=MAP * ~NOTFOUND', '--disable-extensions-except=' + bundle, '--load-extension=' + bundle],
    });
    const pages: number[] = [];
    try {
      await context.route(/^https?:\/\//, route => {
        const u = new URL(route.request().url());
        if (u.origin === 'https://github.com') {
          if (u.pathname.endsWith('/files')) return route.fulfill({ contentType: 'text/html', body:
            u.pathname.endsWith('/7/files') ? '<div id="diff-seven"><div data-path="change-7.ts">Old diff</div></div>' : diff });
          // Hold the old DOM across two real 500ms URL-watcher ticks. The
          // fixture's completion control releases the delayed Turbo body update.
          return route.fulfill({ contentType: 'text/html', body: `<!doctype html>
            <meta name="octolytics-dimension-repository_nwo" content="acme/demo"><main>
            <div data-component="TitleArea"><h2 data-component="PH_Title">Same title<span id="number">#7</span></h2>
            <h1 data-component="Heading"><span data-component="Text">Same title</span></h1></div>
            <div id="diffstat"><b class="color-fg-success">12000</b><b class="color-fg-danger">1</b></div><b id="files_tab_counter">1</b>
            <a href="${target}" onclick="event.preventDefault();history.pushState(null,'',this.href);document.getElementById('finish').disabled=true;
              setTimeout(()=>document.getElementById('finish').disabled=false,1200)">Next pull request</a>
            <a href="/acme/demo/pull/7" onclick="event.preventDefault();history.pushState(null,'',this.href);
              document.getElementById('number').textContent='#7';document.getElementById('files_tab_counter').textContent='1';
              document.getElementById('review').replaceChildren()">Previous pull request</a>
            <button id="finish" disabled onclick="document.getElementById('number').textContent='#8';
              document.getElementById('files_tab_counter').textContent='${view === 'files' ? 1 : 101}';
              document.getElementById('review').replaceChildren(document.querySelector('template').content.cloneNode(true));
              document.dispatchEvent(new Event('turbo:load'))">Finish loading review</button>
            <template>${view === 'files' ? diff : ''}</template><section id="review"></section>
            <a href="#review">Jump within review</a><button onclick="document.dispatchEvent(new Event('turbo:load'))">Refresh unchanged review</button></main>` });
        }
        const api = /^\/repos\/acme\/demo\/pulls\/(7|8)\/(files|comments)$/.exec(u.pathname);
        if (u.origin !== 'https://api.github.com' || !api) return route.abort();
        const json = (body: object) => route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: body });
        if (api[2] === 'comments') return json([]);
        const pageNumber = Number(u.searchParams.get('page'));
        if (api[1] === '8') pages.push(pageNumber);
        const names = api[1] === '7' ? ['change-7.ts'] : view === 'conversation' && pageNumber === 1
          ? Array.from({ length: 100 }, (_, i) => `first-page-${i}.ts`) : [name];
        return json(names.map(filename => ({ filename, sha: api[1].repeat(40), additions: 1, deletions: 0, changes: 1, status: 'modified' })));
      });
      const page = await context.newPage();
      await page.goto(root + '/7?treeglyph-config-sidebarToggleMode=%22persistent%22&treeglyph-config-intelligentToggle=true');
      const panel = page.locator('#treeglyph-root .treeglyph-side-bar-body-wrapper');
      const old = panel.locator('a.node-item[title="change-7.ts"]');
      const row = panel.locator(`a.node-item[title="${name}"]`);
      for (let visit = 1; visit <= (view === 'files' ? 2 : 1); visit++) {
        // Go back without a Turbo event, then revisit the last settled URL.
        if (visit > 1) await page.getByRole('link', { name: 'Previous pull request' }).click();
        await expect(old).toBeVisible();
        await page.getByRole('link', { name: 'Next pull request' }).click();
        await expect(page).toHaveURL(target);
        const finish = page.getByRole('button', { name: 'Finish loading review' });
        await expect(finish).toBeEnabled();
        await info.attach(`target-api-pages-before-swap-${visit}`, { body: JSON.stringify(pages), contentType: 'application/json' });
        await finish.click();
        await expect(row).toHaveAttribute('href', root + '/8/files#diff-eight');
        await expect(row.getByTitle('Reviewed', { exact: true })).toBeVisible();
        await expect(old).toHaveCount(0);
      }
      const requests = pages.length;
      await page.getByRole('link', { name: 'Jump within review' }).click();
      await page.getByRole('button', { name: 'Refresh unchanged review' }).click();
      // Give a redundant request, including one from the 500ms URL poll, time to arrive.
      await page.waitForTimeout(650);
      await expect(row).toBeVisible();
      expect(pages).toHaveLength(requests);
    } finally { await context.close(); }
  });
}
