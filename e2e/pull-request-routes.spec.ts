import path from 'node:path';
import { chromium, expect, test } from '@playwright/test';

const root = 'https://github.com/acme/demo/pull';
const modern = (n: string, title = 'Same title') => `<div data-component="TitleArea"><h2 data-component="PH_Title">${title}<span>#${n}</span> merged</h2>
  <h1 data-component="Heading"><span data-component="Text">${title}</span></h1></div>`;
const classic = '<h1 class="gh-header-title"><bdi class="js-issue-title markdown-title">Same title</bdi><span>#7</span></h1>';
const diff = (id: string, viewed: boolean) => `<div id="diff-${id}"><div data-path="sample.ts">Diff ${id}</div>
  <input type="checkbox" name="viewed" ${viewed ? 'checked' : ''}></div>`;
const filesView = (u: URL) => u.pathname.endsWith('/changes')
  ? diff(u.search ? 'single' : 'all', !!u.search) : diff(u.search ? 'no-space' : 'standard', !!u.search);

for (const flow of ['settled tab', 'polled history', 'outgoing count'] as const) {
  test(`PR tree follows the target route and document: ${flow}`, async ({}, info) => {
    const bundle = path.resolve(__dirname, '../dist/chrome-edge');
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium', executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
      args: ['--disable-sync', '--disable-background-networking', '--no-proxy-server',
        '--host-resolver-rules=MAP * ~NOTFOUND', '--disable-extensions-except=' + bundle, '--load-extension=' + bundle],
    });
    const pages: string[] = [];
    const fetchedViews: string[] = [];
    try {
      await context.route(/^https?:\/\//, route => {
        const u = new URL(route.request().url());
        if (u.origin === 'https://github.com' && /^\/acme\/demo\/pull\/[78](\/files|\/changes)?$/.test(u.pathname)) {
          if (route.request().resourceType() === 'fetch') fetchedViews.push(u.pathname + u.search);
          const initial = u.pathname.endsWith('/7') || u.pathname.endsWith('/changes');
          const shell = `<main><section id="heading">${u.pathname.endsWith('/7') ? modern('7', flow === 'outgoing count' ? 'Large change' : undefined) : classic}</section>
            <section id="review">${u.pathname.endsWith('/changes') ? filesView(u) : ''}</section>`;
          // Real link clicks and Back drive the host's document swaps. Only
          // the first flow emits turbo:load; the second exercises the URL poll.
          const tab = `<a href="${root}/7/files?w=1" onclick="event.preventDefault();history.pushState(null,'',this.href);
            heading.replaceChildren(document.querySelector('#file-heading').content.cloneNode(true));
            review.replaceChildren(document.querySelector('#file-view').content.cloneNode(true));
            document.dispatchEvent(new Event('turbo:load'))">Files changed</a>
            <template id="file-heading">${classic}</template><template id="file-view">${diff('no-space', true)}</template>`;
          const historyNav = `<a href="${root}/8/changes" onclick="event.preventDefault();history.pushState(null,'',this.href);render()">All changes</a>
            <template id="all">${diff('all', false)}</template><template id="single">${diff('single', true)}</template>
            <script>function render(){review.replaceChildren(document.querySelector(location.search ? '#single' : '#all').content.cloneNode(true))}
            addEventListener('popstate',render)</script>`;
          // Keep the 3000-file PR DOM visible for two URL-poll ticks while
          // replies for the single-file target are already available.
          const large = `<div id="diffstat"><b class="color-fg-success">12000</b><b class="color-fg-danger">8</b></div><b id="files_tab_counter">3000</b>
            <a href="${root}/8" onclick="event.preventDefault();history.pushState(null,'',this.href);setTimeout(()=>finish.disabled=false,1200)">Small PR</a>
            <button id="finish" disabled onclick="heading.replaceChildren(document.querySelector('#small').content.cloneNode(true));
            document.querySelector('#files_tab_counter').textContent='1';document.dispatchEvent(new Event('turbo:load'))">Finish loading</button>
            <template id="small">${modern('8', 'Small fix')}</template>`;
          return route.fulfill({ contentType: 'text/html', body: `<!doctype html><meta name="octolytics-dimension-repository_nwo" content="acme/demo">
            ${initial ? shell + (flow === 'settled tab' ? tab : flow === 'polled history' ? historyNav : large) + '</main>' : filesView(u)}` });
        }
        const api = /^\/repos\/acme\/demo\/pulls\/(7|8)\/(files|comments)$/.exec(u.pathname);
        if (u.origin !== 'https://api.github.com' || !api) return route.abort();
        const n = Number(u.searchParams.get('page'));
        if (api[2] === 'files') pages.push(`${api[1]}:${n}`);
        const names = api[2] !== 'files' ? [] : flow === 'outgoing count' && api[1] === '7'
          ? Array.from({ length: 100 }, (_, i) => n === 1 && i === 0 ? 'sample.ts' : `old/page-${n}/file-${i}.ts`)
          : n === 1 ? ['sample.ts'] : [];
        return route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: names.map(filename => ({
          filename, sha: api[1].repeat(40), additions: 1, deletions: 0, changes: 1, status: 'modified',
        })) });
      });
      const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
      const options = await context.newPage();
      await options.goto(new URL('/options.html', worker.url()).href);
      await options.evaluate(() => (globalThis as typeof globalThis & { chrome: typeof import('webextension-polyfill') }).chrome.storage.local.set({
        'platform_github.com': { sidebarToggleMode: 'persistent', intelligentToggle: true, deferToNativeFileTree: false },
      }));
      const page = await context.newPage();
      const row = page.locator('#treeglyph-root a.node-item[title="sample.ts"]');
      const reviewed = row.getByTitle('Reviewed', { exact: true });
      const single = root + '/8/changes?mode=single';
      await page.goto(flow === 'polled history' ? single : root + '/7');
      if (flow === 'outgoing count') {
        // The large tree is virtualized. Wait for a rendered old file, rather
        // than assuming a particular root row is visible below 3000 entries.
        await expect(page.locator('#treeglyph-root a.node-item[href*="/pull/7/files"]').first()).toBeVisible();
        expect(new Set(pages.filter(p => p.startsWith('7:'))).size).toBe(30);
      } else {
        await expect(row).toHaveAttribute('href', flow === 'polled history' ? single + '#diff-single' : root + '/7/files#diff-standard');
      }
      if (flow === 'settled tab') {
        await page.getByRole('link', { name: 'Files changed' }).click();
        await expect(page).toHaveURL(root + '/7/files?w=1');
        await expect(row).toHaveAttribute('href', root + '/7/files?w=1#diff-no-space');
        await expect(reviewed).toBeVisible();
        expect(fetchedViews).not.toContain('/acme/demo/pull/7/files?w=1'); // settled Files reuses the loaded document
        await row.getByText('sample.ts', { exact: true }).click();
        await expect(page).toHaveURL(root + '/7/files?w=1#diff-no-space');
      } else if (flow === 'polled history') {
        await expect(reviewed).toBeVisible();
        await page.getByRole('link', { name: 'All changes' }).click();
        await expect(row).toHaveAttribute('href', root + '/8/changes#diff-all');
        await expect(reviewed).toHaveCount(0);
        await page.goBack();
        await expect(page).toHaveURL(single);
        await expect(row).toHaveAttribute('href', single + '#diff-single');
        await expect(reviewed).toBeVisible();
        await expect(page.locator('#treeglyph-root a.branch-name')).toHaveText('Same title');
      } else {
        await page.getByRole('link', { name: 'Small PR' }).click();
        const finish = page.getByRole('button', { name: 'Finish loading' });
        await expect(finish).toBeEnabled();
        const beforeSwap = pages.filter(p => p.startsWith('8:'));
        await info.attach('target-pages-before-swap', { body: JSON.stringify(beforeSwap), contentType: 'application/json' });
        expect(beforeSwap.filter(p => p !== '8:1')).toEqual([]);
        const badge = page.locator('#treeglyph-root a.branch-name');
        if (beforeSwap.length) await expect(badge).toHaveText('#8'); // don't present the outgoing title as the target PR
        await finish.click();
        await expect(row).toHaveAttribute('href', root + '/8/files#diff-standard');
        expect(pages.filter(p => p.startsWith('8:')).every(p => p === '8:1')).toBe(true);
        await expect(badge).toContainText('Small fix');
      }
    } finally { await context.close(); }
  });
}
