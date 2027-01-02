import path from 'node:path';
import { chromium, expect, test, type Page } from '@playwright/test';
import type Browser from 'webextension-polyfill';

const bundle = path.resolve(__dirname, '../dist/chrome-edge');
const repo = 'https://github.com/acme/demo';
const fixture = (source: boolean, controls: string) => `<!doctype html><html lang="en"><head>
<meta name="octolytics-dimension-repository_nwo" content="acme/demo">
<style>
html::-webkit-scrollbar{width:16px} .details{container-type:inline-size}
@container (max-width:800px){.wrapping-details{min-height:110vh}}
body{margin:0} header{padding:10px} main{padding:16px}
@media(min-width:768px){
  .repo-summary{display:grid;grid-template-columns:minmax(0,1fr) 224px;gap:16px;align-items:center}
  .code-tools{min-width:400px;text-align:right} .code-tools button{width:108px} h2{margin:0}
}
</style></head><body><main>
<header><span itemprop="author"><a rel="author">acme</a></span> / <strong itemprop="name"><a href="/acme/demo">demo</a></strong></header>
${source ? '<button id="branch-picker-repos-header-ref-selector"><span>main</span></button><a href="/acme/demo">Return to overview</a>' : '<a href="/acme/demo/tree/main">View source</a>'}
<section class="repo-summary"><div class="code-tools"><button>Code</button></div><h2>About</h2></section>
<button onclick="const next=document.createElement('body');next.append(document.querySelector('main').cloneNode(true));document.body.replaceWith(next);document.dispatchEvent(new Event('turbo:load'))">Refresh overview</button>
<details><summary>More history</summary><p style="height:110vh">History</p></details>
<section class="details"><details><summary>Wrapping details</summary><p class="wrapping-details">Details</p></details></section>
${controls}
</main></body></html>`;

async function withRepo(config: object, run: (page: Page) => Promise<void>, controls = '') {
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    ignoreDefaultArgs: ['--hide-scrollbars'], // Exercise a real classic scrollbar when content overflows.
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: ['--disable-sync', '--disable-background-networking', '--no-proxy-server',
      '--host-resolver-rules=MAP * ~NOTFOUND', '--disable-extensions-except=' + bundle, '--load-extension=' + bundle],
    viewport: { width: 1440, height: 900 },
  });
  try {
    await context.route(/^https?:\/\//, route => {
      const url = new URL(route.request().url());
      if (url.origin === 'https://github.com' && ['/acme/demo', '/acme/demo/tree/main'].includes(url.pathname))
        return route.fulfill({ contentType: 'text/html', body: fixture(url.pathname.endsWith('/tree/main'), controls) });
      if (url.origin !== 'https://api.github.com') return route.abort();
      const json = (body: object) => route.fulfill({ json: body, headers: { 'access-control-allow-origin': '*' } });
      // biome-ignore lint/style/useNamingConvention: the fixture mirrors GitHub's API.
      if (url.pathname === '/repos/acme/demo') return json({ default_branch: 'main' });
      if (url.pathname === '/repos/acme/demo/git/trees/main') return json({
        sha: 'a'.repeat(40), tree: [{ path: 'README.md', mode: '100644', type: 'blob', sha: 'b'.repeat(40) }], truncated: false,
      });
      return route.abort();
    });
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    const options = await context.newPage();
    await options.goto(new URL('/options.html', worker.url()).href);
    // Seed saved preferences in this disposable profile; all transitions below use the UI.
    await options.evaluate(value => (globalThis as typeof globalThis & { chrome: typeof Browser })
      .chrome.storage.local.set({ 'platform_github.com': value }), config);
    const page = await context.newPage();
    await page.goto(repo);
    await run(page);
  } finally { await context.close(); }
}

for (const policy of [null, false] as const) {
  test(`pin keeps an open floating tree without replacing the ${policy === null ? 'automatic' : 'saved closed'} navigation policy`, async ({}, info) => {
    await withRepo({ sidebarToggleMode: 'float', intelligentToggle: policy, sidebarPlacement: 'right' }, async page => {
      const panel = page.locator('.treeglyph-side-bar-body-wrapper');
      const handle = page.locator('.treeglyph-toggle-show-button');
      const pin = panel.getByRole('button', { name: 'Toggle sidebar dock mode between float and persistent' });
      const row = panel.getByText('README.md', { exact: true });
      await expect(panel).toHaveClass(/collapsed/);
      await handle.hover();
      await expect(row).toBeVisible();
      await pin.click();
      await expect(panel).toHaveClass(/toggle-mode-persistent/);
      await page.screenshot({ path: info.outputPath('pin-after-click.png') });
      await expect(row).toBeVisible(); // No second click to reopen.
      await expect(pin).toBeFocused();
      await page.mouse.move(2, 2);
      await expect(page.locator('body')).toHaveCSS('margin-right', '288px');
      // A keyboard unpin/repin keeps the same visible panel and focused control.
      await pin.press('Enter');
      await expect(panel).toHaveClass(/toggle-mode-float/);
      await expect(row).toBeVisible();
      await pin.press('Enter');
      await expect(panel).toHaveClass(/toggle-mode-persistent/);
      await expect(row).toBeVisible();
      await expect(pin).toBeFocused();
      await page.getByRole('link', { name: 'View source' }).click();
      await expect(panel).toHaveClass(/toggle-mode-persistent/);
      if (policy === null) await expect(row).toBeVisible();
      else await expect(panel).toHaveClass(/collapsed/);
      await page.getByRole('link', { name: 'Return to overview' }).click();
      await expect(panel).toHaveClass(/toggle-mode-persistent.*collapsed/);
      await expect(row).toBeHidden();
      await handle.click();
      await expect(row).toBeVisible();
      await page.reload();
      if (policy === null) await expect(panel).toHaveClass(/toggle-mode-persistent.*collapsed/);
      else await expect(row).toBeVisible(); // A deliberate open *does* update manual memory.
    });
  });
}

test('an explicit pin keeps the file tree across an anchor but not a same-document page change', async () => {
  await withRepo({ sidebarToggleMode: 'float', intelligentToggle: false }, async page => {
    const panel = page.locator('.treeglyph-side-bar-body-wrapper');
    const row = panel.getByText('README.md', { exact: true });
    await page.locator('.treeglyph-toggle-show-button').hover();
    await expect(row).toBeVisible();
    await panel.getByRole('button', { name: 'Toggle sidebar dock mode between float and persistent' }).click();
    await expect(row).toBeVisible();
    await page.getByRole('link', { name: 'Jump to history' }).click();
    await expect(page).toHaveURL(repo + '#history');
    // A native fragment click emits no Turbo event. Give the 500ms URL watcher
    // a full tick before asserting that the still-visible file tree was retained.
    await page.waitForTimeout(750);
    await expect(row).toBeVisible();
    await page.getByRole('button', { name: 'Refresh overview' }).click();
    await expect(row).toBeVisible();
    await page.getByRole('link', { name: 'History view' }).click();
    await expect(page).toHaveURL(repo + '?view=history');
    await expect(panel).toHaveClass(/collapsed/);
  }, `<a href="#history">Jump to history</a><p id="history">History</p>
    <a href="?view=history" onclick="event.preventDefault();history.pushState(null,'',this.href);document.dispatchEvent(new Event('turbo:load'))">History view</a>`);
});

test('an explicit close or a changed expansion setting supersedes the retained pin', async () => {
  await withRepo({ sidebarToggleMode: 'float', intelligentToggle: false }, async page => {
    const panel = page.locator('.treeglyph-side-bar-body-wrapper');
    const handle = page.locator('.treeglyph-toggle-show-button');
    const pin = panel.getByRole('button', { name: 'Toggle sidebar dock mode between float and persistent' });
    await handle.hover();
    await pin.click();
    await panel.getByRole('button', { name: 'Collapse sidebar', exact: true }).click();
    // Closing an explicit pin can leave the saved value unchanged (already false).
    await page.getByRole('button', { name: 'Refresh overview' }).click();
    await expect(panel).toHaveClass(/collapsed/);
    await handle.click();
    await pin.click();
    await expect(panel).toHaveClass(/toggle-mode-float/);
    await pin.click();
    await panel.getByRole('button', { name: 'Settings', exact: true }).click();
    await panel.getByRole('switch', { name: 'Auto expand' }).click();
    await expect(panel).toHaveClass(/collapsed/); // Auto does not open on this overview.
  });
});

for (const reveal of ['shortcut', 'handle'] as const) {
  test(`a ${reveal} cannot remember an expansion while a fatal error hides the panel`, async () => {
    await withRepo({ sidebarToggleMode: 'persistent', intelligentToggle: false, focusSearchInputShortcut: 'alt+k' }, async page => {
      const panel = page.locator('.treeglyph-side-bar-body-wrapper');
      const handle = page.locator('.treeglyph-toggle-show-button');
      const treeUrl = '**/repos/acme/demo/git/trees/main*';
      await page.context().route(treeUrl, route => route.fulfill({
        status: 500, json: { message: 'Fixture server failure' }, headers: { 'access-control-allow-origin': '*' },
      }));
      await page.reload();
      await expect(handle).toHaveClass(/error/);
      await expect(page.getByText('GitHub server went down.', { exact: true })).toBeAttached();
      if (reveal === 'shortcut') await page.keyboard.press('Alt+k');
      else await handle.click();
      await expect(panel).toHaveClass(/collapsed/);
      await page.context().unroute(treeUrl); // The next load receives the normal fixture tree.
      await page.reload();
      await expect(handle).not.toHaveClass(/error/);
      await expect(panel).toHaveClass(/toggle-mode-persistent.*collapsed/);
      await handle.click();
      await expect(panel.getByText('README.md', { exact: true })).toBeVisible();
    });
  });
}

test('ordinary pin reserves a gutter only while the host has room, on either saved side', async ({}, info) => {
  await withRepo({ sidebarToggleMode: 'persistent', intelligentToggle: true, sidebarPlacement: 'right' }, async page => {
    const panel = page.locator('.treeglyph-side-bar-body-wrapper');
    const handle = page.locator('.treeglyph-toggle-show-button');
    const row = panel.getByText('README.md', { exact: true });
    const collapse = panel.getByRole('button', { name: 'Collapse sidebar', exact: true });
    const cog = panel.getByRole('button', { name: 'Settings', exact: true });
    // The host chooses its two-column Code/About layout by viewport. Verify its
    // usable body and painted control geometry, not an extension state flag.
    const host = () => page.evaluate(() => {
      const code = document.querySelector('.code-tools button')!.getBoundingClientRect();
      const about = document.querySelector('.repo-summary h2')!.getBoundingClientRect();
      return { width: document.body.getBoundingClientRect().width, overlap: code.right > about.left && code.left < about.right && code.top < about.bottom && code.bottom > about.top };
    });
    await expect(row).toBeVisible();
    for (const side of ['right', 'left'] as const) {
      if (side === 'left') {
        await cog.click();
        await panel.getByRole('radio', { name: 'Left', exact: true }).check();
        await panel.getByRole('button', { name: 'Close settings' }).click();
      }
      await expect(panel).toHaveClass(new RegExp('placement-' + side));
      await expect.poll(host).toEqual({ width: 1152, overlap: false });
      await page.setViewportSize({ width: 820, height: 520 });
      await expect(row).toBeVisible();
      await page.screenshot({ path: info.outputPath(`narrow-pinned-${side}.png`) });
      await expect.poll(host).toEqual({ width: 820, overlap: false });
      await expect(panel).toHaveClass(/toggle-mode-persistent/);
      await collapse.click();
      await expect(row).toBeHidden();
      await expect.poll(host).toEqual({ width: 820, overlap: false });
      await handle.click();
      await expect(row).toBeVisible();
      await expect.poll(host).toEqual({ width: 820, overlap: false });
      await page.setViewportSize({ width: 1440, height: 900 });
      await expect.poll(host).toEqual({ width: 1152, overlap: false });
    }
    // A wide window can also become cramped when the user widens the panel.
    // The host recovers its gutter as soon as the panel fits again.
    const grip = panel.locator('.treeglyph-resize-handler');
    const drag = async (delta: number) => {
      const box = await grip.boundingBox();
      if (!box) throw new Error('Missing resize grip');
      const x = box.x + box.width / 2, y = box.y + 32;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + delta, y, { steps: 6 });
      await page.mouse.up();
    };
    await drag(490);
    await expect.poll(host).toEqual({ width: 1440, overlap: false });
    await expect(row).toBeVisible();
    await drag(-490);
    await expect.poll(host).toEqual({ width: 1152, overlap: false });
  });
});


test('pin follows the usable layout viewport as classic scrollbars come and go', async ({}, info) => {
  await withRepo({ sidebarToggleMode: 'persistent', intelligentToggle: true }, async page => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await expect(page.locator('.node-item[title="README.md"]')).toBeVisible();
    await page.setViewportSize({ width: 1050, height: 520 });
    const widths = () => page.evaluate(() => [window.innerWidth, document.documentElement.clientWidth, document.body.clientWidth]);
    // With no scrollbar, the 281px gutter leaves 769px. A real 16px
    // scrollbar makes that only 753px, without resizing the window or panel.
    await expect.poll(widths).toEqual([1050, 1050, 769]);
    const history = page.getByText('More history', { exact: true });
    await history.click();
    await expect.poll(() => page.evaluate(() => document.documentElement.clientWidth)).toBe(1034);
    await page.screenshot({ path: info.outputPath('classic-scrollbar.png') });
    await expect.poll(widths).toEqual([1050, 1034, 1034]);
    await history.click();
    await expect.poll(widths).toEqual([1050, 1050, 769]);

    // Narrowing the host can itself create overflow. Stay overlaid rather
    // than alternating reserve/unreserve as the scrollbar appears/disappears.
    const wrap = page.getByText('Wrapping details', { exact: true });
    await wrap.click();
    await expect.poll(widths).toEqual([1050, 1050, 1050]);
    const frameWidths = await page.evaluate(async () => {
      const observed = new Set<number>();
      for (let frame = 0; frame < 8; frame++) {
        await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
        observed.add(document.body.clientWidth);
      }
      return [...observed];
    });
    expect(frameWidths).toEqual([1050]);
    await wrap.click();
    await expect.poll(widths).toEqual([1050, 1050, 769]);
    expect(errors).toEqual([]);
  });
});


for (const floor of ['html{height:100%}', 'html{min-height:100vh}', 'html{height:100%}body{min-height:100vh}']) {
  test(`pin follows changing content on the current and replaced body with ${floor}`, async ({}, info) => {
    await withRepo({ sidebarToggleMode: 'persistent', intelligentToggle: true }, async page => {
      // A host can keep the root viewport-sized even as its body contents change.
      await page.addStyleTag({ content: floor });
      await page.setViewportSize({ width: 1050, height: 520 });
      const row = page.locator('.node-item[title="README.md"]');
      const usable = () => page.evaluate(() => [document.documentElement.clientWidth, document.body.clientWidth]);
      await expect(row).toBeVisible();
      await expect.poll(usable).toEqual([1050, 769]);
      const wrap = page.getByText('Wrapping details', { exact: true });
      for (const replaceBody of [false, true]) {
        await wrap.click();
        await expect.poll(usable).toEqual([1050, 1050]);
        // After the overlay settles, changing only TreeGlyph's own file tree
        // must not repeatedly try a gutter while this host content is unchanged.
        const stopCounting = await page.evaluateHandle(async () => {
          await new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r())));
          let count = 0;
          const observer = new MutationObserver(records => { count += records.length; });
          observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-with-treeglyph-spacing'] });
          return () => { observer.disconnect(); return count; };
        });
        const search = page.getByRole('textbox', { name: 'Search files' });
        await search.fill('README');
        await expect(row).toBeVisible();
        await search.clear();
        // Measure the settled frames, not wall-clock rendering speed.
        const changes = await stopCounting.evaluate(async stop => {
          for (let frame = 0; frame < 5; frame++)
            await new Promise<void>(r => requestAnimationFrame(() => r()));
          return stop();
        });
        await stopCounting.dispose();
        expect(changes).toBe(0);
        // The fixture's visible refresh control emulates a Turbo host replacing
        // its body. The real mount watcher reconnects the existing extension.
        if (replaceBody) {
          await page.getByRole('button', { name: 'Refresh overview' }).click();
          await expect(row).toBeVisible();
        }
        await wrap.click();
        await expect.poll(usable).toEqual([1050, 769]);
      }
      await page.screenshot({ path: info.outputPath('restored-gutter.png') });
    });
  });
}

test('an accepted gutter releases when a fixed-size host starts scrolling', async () => {
  await withRepo({ sidebarToggleMode: 'persistent', intelligentToggle: true }, async page => {
    await page.addStyleTag({ content: 'html{width:100vw;height:100%;overflow-x:hidden}body{height:100%}' });
    const widths = () => page.evaluate(() => [document.documentElement.clientWidth, document.body.clientWidth]);
    await expect(page.locator('.node-item[title="README.md"]')).toBeVisible();
    await page.setViewportSize({ width: 1050, height: 520 });
    await expect.poll(widths).toEqual([1050, 769]); // The gutter is already accepted.
    const history = page.getByText('More history', { exact: true });
    await history.click(); // Only the usable viewport loses 16px; the outer boxes stay fixed.
    await expect.poll(widths).toEqual([1034, 1050]);
    await history.click();
    await expect.poll(widths).toEqual([1050, 769]);
  });
});

test('a scrollbar that outlasts a rejected gutter does not strand a fixed-size host', async () => {
  await withRepo({ sidebarToggleMode: 'persistent', intelligentToggle: true }, async page => {
    await page.addStyleTag({ content: 'html{width:100vw;height:100%;overflow-x:hidden}body{height:100%}' });
    const widths = () => page.evaluate(() => [document.documentElement.clientWidth, document.body.clientWidth]);
    const wrap = page.getByText('Wrapping details', { exact: true });
    const history = page.getByText('More history', { exact: true });
    await expect(page.locator('.node-item[title="README.md"]')).toBeVisible();
    await page.setViewportSize({ width: 820, height: 520 });
    await wrap.click();
    await page.setViewportSize({ width: 1050, height: 520 });
    await expect.poll(widths).toEqual([1050, 1050]); // Gutter trial creates a scrollbar.
    await history.click();
    await expect.poll(widths).toEqual([1034, 1050]); // Even the overlay now scrolls.
    await wrap.click();
    await history.click(); // The layout viewport gains room, but neither fixed outer box resizes.
    await expect.poll(widths).toEqual([1050, 769]);
  });
});

for (const source of ['transition', 'reduced-motion toggle', 'image'] as const) {
  test(`a descendant-only ${source} resize restores space without another host DOM edit`, async () => {
    const svg = (height: number) => `<svg xmlns="http://www.w3.org/2000/svg" width="208" height="${height}"/>`;
    const controls = source !== 'image'
      ? '<input id="compact" type="checkbox"><label for="compact">Compact preview</label><div class="preview-chart"></div>'
      : `<button onclick="this.nextElementSibling.src='/compact-preview.svg'">Load compact preview</button>
          <img class="preview-chart" alt="" src="data:image/svg+xml,${encodeURIComponent(svg(208))}">`;
    await withRepo({ sidebarToggleMode: 'persistent', intelligentToggle: true }, async page => {
      // Only a nested chart changes. The fixed outer boxes never notify a resize.
      if (source === 'reduced-motion toggle') await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.addStyleTag({ content: `
        html,body,main{height:100%;box-sizing:border-box}
        .preview{container-type:inline-size}
        div.preview-chart{height:40vh}
        @media(prefers-reduced-motion:no-preference){div.preview-chart{transition:height 350ms}}
        img.preview-chart{display:block;width:208px}
        #compact:checked ~ .preview-chart{height:10px}
        @container(max-width:800px){.preview-extra{height:48vh}}` });
      const widths = () => page.evaluate(() => [document.documentElement.clientWidth, document.body.clientWidth]);
      await expect(page.locator('.node-item[title="README.md"]')).toBeVisible();
      await page.setViewportSize({ width: 1050, height: 520 });
      await expect.poll(widths).toEqual([1050, 769]);
      await page.getByText('Open preview', { exact: true }).click();
      await expect.poll(widths).toEqual([1050, 1050]);
      const chart = page.locator('.preview-chart');
      await expect(chart).toHaveCSS('height', '208px');
      if (source !== 'image') {
        if (source === 'reduced-motion toggle') await expect(chart).toHaveCSS('transition-duration', '0s');
        await page.getByRole('checkbox', { name: 'Compact preview' }).check();
      } else {
        const requested = Promise.withResolvers<void>();
        const release = Promise.withResolvers<void>();
        await page.route('**/compact-preview.svg', async route => {
          requested.resolve();
          await release.promise;
          await route.fulfill({ contentType: 'image/svg+xml', body: svg(10) });
        });
        try {
          await page.getByRole('button', { name: 'Load compact preview' }).click();
          await requested.promise;
          // Finish the retry for the src mutation while the previous image is
          // still displayed. Only the response's intrinsic size can restore space.
          await page.evaluate(() => new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
          await expect.poll(widths).toEqual([1050, 1050]);
        } finally { release.resolve(); }
      }
      await expect(chart).toHaveCSS('height', '10px');
      await expect.poll(widths).toEqual([1050, 769]);
    }, `<details class="preview"><summary>Open preview</summary>${controls}<div class="preview-extra"></div></details>`);
  });
}

test('the open overlay never imposes a wider GitHub body than the layout viewport', async ({}, info) => {
  await withRepo({ sidebarToggleMode: 'persistent', intelligentToggle: true }, async page => {
    await expect(page.locator('.node-item[title="README.md"]')).toBeVisible();
    await page.setViewportSize({ width: 1024, height: 520 });
    await page.getByText('More history', { exact: true }).click();
    const geometry = () => page.evaluate(() => ({
      layout: document.documentElement.clientWidth, body: document.body.clientWidth, scroll: document.documentElement.scrollWidth,
    }));
    await expect.poll(() => page.evaluate(() => document.documentElement.clientWidth)).toBe(1008);
    await page.screenshot({ path: info.outputPath('overlay-at-host-breakpoint.png') });
    await expect.poll(geometry).toEqual({ layout: 1008, body: 1008, scroll: 1008 });
  });
});


for (const side of ['left', 'right'] as const) {
  test(`a ${side} pin respects the host's untouched opposite margin`, async ({}, info) => {
    await withRepo({ sidebarToggleMode: 'persistent', intelligentToggle: true, sidebarPlacement: side }, async page => {
      // The untouched opposite margin consumes part of the nominal content
      // budget; actual host width, not just viewport minus gutter, must fit.
      const panel = page.locator('.treeglyph-side-bar-body-wrapper');
      await expect(panel.locator('.node-item[title="README.md"]')).toBeVisible();
      await page.addStyleTag({ content: 'html body{margin:0 9px 0 7px}' });
      await page.setViewportSize({ width: 1050, height: 520 });
      const bounds = () => page.evaluate(() => {
        const { width } = document.body.getBoundingClientRect();
        const styles = getComputedStyle(document.body);
        return [width, parseFloat(styles.marginLeft), parseFloat(styles.marginRight)];
      });
      await panel.getByRole('button', { name: 'Collapse sidebar', exact: true }).click();
      await expect.poll(bounds).toEqual([1034, 7, 9]); // The host's own unindented control.
      await page.locator('.treeglyph-toggle-show-button').click();
      await expect(panel.locator('.node-item[title="README.md"]')).toBeVisible();
      await page.screenshot({ path: info.outputPath('host-margins.png') });
      await expect.poll(bounds).toEqual([1034, 7, 9]);
      await page.setViewportSize({ width: 1440, height: 900 });
      await expect.poll(bounds).toEqual(side === 'right' ? [1145, 7, 288] : [1143, 288, 9]);
    });
  });
}
