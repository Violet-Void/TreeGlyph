import path from 'node:path';
import type Browser from 'webextension-polyfill';
import { chromium, expect, test, type Locator } from '@playwright/test';

test('the tree cogwheel edits site icon preferences and can return each to its global default', async ({}, info) => {
  const bundle = path.resolve(__dirname, '../dist/chrome-edge');
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: [
      '--disable-extensions-except=' + bundle,
      '--load-extension=' + bundle,
      '--disable-sync',
      '--disable-background-networking',
      '--no-proxy-server',
      '--host-resolver-rules=MAP * ~NOTFOUND',
    ],
    viewport: { width: 1100, height: 900 },
  });
  const errors: string[] = [];
  try {
    await context.route(/^https?:\/\//, (route) => {
      const u = new URL(route.request().url());
      if (
        u.origin === 'https://github.com' &&
        u.pathname === '/acme/demo/tree/main'
      )
        return route.fulfill({
          contentType: 'text/html',
          body: '<!doctype html><meta name="octolytics-dimension-repository_nwo" content="acme/demo"><div data-turbo-body><main><span itemprop="author"><a rel="author">acme</a></span><strong itemprop="name"><a href="/acme/demo">demo</a></strong><button id="branch-picker-repos-header-ref-selector"><span>main</span></button></main></div>',
        });
      const json = (body: object) =>
        route.fulfill({
          contentType: 'application/json',
          headers: { 'access-control-allow-origin': '*' },
          body: JSON.stringify(body),
        });
      if (
        u.origin === 'https://api.github.com' &&
        u.pathname === '/repos/acme/demo'
      )
        // biome-ignore lint/style/useNamingConvention: exact GitHub response key.
        return json({ default_branch: 'main' });
      if (
        u.origin === 'https://api.github.com' &&
        u.pathname === '/repos/acme/demo/git/trees/main'
      )
        return json({
          sha: 'a'.repeat(40),
          truncated: false,
          tree: [
            {
              path: 'components',
              type: 'tree',
              mode: '040000',
              sha: 'b'.repeat(40),
            },
            {
              path: 'components/app.tsx',
              type: 'blob',
              mode: '100644',
              sha: 'c'.repeat(40),
            },
            {
              path: 'app.tsx',
              type: 'blob',
              mode: '100644',
              sha: 'c'.repeat(40),
            },
            {
              path: 'README.md',
              type: 'blob',
              mode: '100644',
              sha: 'd'.repeat(40),
            },
            {
              path: 'store',
              type: 'tree',
              mode: '040000',
              sha: 'e'.repeat(40),
            },
            {
              path: 'store/data.ts',
              type: 'blob',
              mode: '100644',
              sha: 'f'.repeat(40),
            },
          ],
        });
      return route.abort();
    });
    const worker =
      context.serviceWorkers()[0] ||
      (await context.waitForEvent('serviceworker'));
    const options = await context.newPage();
    await options.goto(new URL('/options.html', worker.url()).href);
    const global = options.getByRole('group', {
      name: 'Global defaults',
      exact: true,
    });
    const site = options.getByRole('group', {
      name: 'Settings for github.com',
      exact: true,
    });
    const optionSize = (row: Locator) =>
      row.getByRole('combobox', { name: 'Icon Size', exact: true });
    const page = await context.newPage();
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (
        ['error', 'warning'].includes(msg.type()) &&
        msg.location().url.startsWith('chrome-extension://')
      )
        errors.push(msg.text());
    });
    await page.goto(
      'https://github.com/acme/demo/tree/main?treeglyph-config-sidebarToggleMode=%22persistent%22&treeglyph-config-intelligentToggle=true'
    );
    const panel = page.locator(
      '#treeglyph-root .treeglyph-side-bar-body-wrapper'
    );
    const gear = panel.getByRole('button', { name: 'Settings', exact: true });
    const close = panel.getByRole('button', { name: 'Close settings' });
    const section = panel.getByRole('region', {
      name: 'File tree',
      exact: true,
    });
    const size = section.getByRole('combobox', {
      name: 'Icon size',
      exact: true,
    });
    const pack = section.getByRole('combobox', {
      name: 'Material pack',
      exact: true,
    });
    const renderer = section.getByRole('combobox', {
      name: 'File icons',
      exact: true,
    });
    const folder = panel.locator('.node-item[title="components"]');
    const file = panel.locator('.node-item[title="app.tsx"]');
    const width = (icon: Locator) =>
      icon.evaluate((el) => el.getBoundingClientRect().width);
    await expect(folder.locator('img')).toHaveAttribute(
      'src',
      /folder-react-components\.svg$/
    );
    await gear.click();
    await section.screenshot({
      path: info.outputPath('file-tree-before-selection.png'),
    });
    await expect(size).toHaveValue('inherit');
    // Native keypresses, not scripted change events: writes originate in the user's gear.
    await size.press('End');
    await expect(size).toHaveValue('xl');
    await expect(optionSize(site)).toHaveText('Extra Large');
    await expect(optionSize(global)).toHaveText('Medium');
    await pack.press('v');
    await expect(pack).toHaveValue('vue');
    await expect(site.getByRole('combobox', { name: 'Icon Pack' })).toHaveText(
      'Vue'
    );
    await expect(
      global.getByRole('combobox', { name: 'Icon Pack' })
    ).toHaveText('React');
    await expect(
      section.getByText(/reload the page to apply pack changes/i)
    ).toBeVisible();
    const preview = section
      .getByRole('group', { name: 'Standard Material pack preview' })
      .getByRole('img', { name: 'components icon' });
    await expect(preview).toHaveAttribute('src', /folder-vue\.svg$/);
    await expect.poll(() => width(preview)).toBe(20);
    await expect
      .poll(() =>
        preview.evaluate(
          (img: HTMLImageElement) => img.complete && img.naturalWidth > 0
        )
      )
      .toBe(true);
    const theme = panel.getByRole('combobox', { name: 'Theme', exact: true });
    const scroller = panel.locator('.treeglyph-settings-bar-content');
    for (const palette of ['dark-void', 'light-paper']) {
      await theme.selectOption(palette);
      await expect(page.locator('#treeglyph-root')).toHaveAttribute(
        'data-treeglyph-scheme',
        palette
      );
      await expect
        .poll(() => scroller.evaluate((el) => el.scrollWidth - el.clientWidth))
        .toBeLessThanOrEqual(1);
      await section.screenshot({
        path: info.outputPath('cogwheel-' + palette + '.png'),
      });
    }
    await close.click();
    await expect.poll(() => width(folder.locator('img'))).toBe(20);
    await expect.poll(() => width(file.locator('img'))).toBe(20);
    await page.reload();
    await expect(folder.locator('img')).toHaveAttribute(
      'src',
      /folder-vue\.svg$/
    );
    await expect.poll(() => width(file.locator('img'))).toBe(20);
    await gear.click();
    await expect(size).toHaveValue('xl');
    await expect(pack).toHaveValue('vue');

    // Changing Options' global size does not override the pinned site value.
    await optionSize(global).click();
    await options.getByRole('option', { name: 'Small', exact: true }).click();
    await expect(optionSize(site)).toHaveText('Extra Large');
    await page.bringToFront();
    await expect(
      section.getByText('Global: Small', { exact: true })
    ).toBeVisible();
    await size.press('Home');
    await expect(size).toHaveValue('inherit');
    await expect(optionSize(site)).toHaveText('Small');
    await expect(pack).toHaveValue('vue'); // Clearing size does not clear pack.
    await renderer.selectOption('rich');
    await expect(pack).toHaveCount(0);
    await close.click();
    await expect(file.locator('img')).toHaveAttribute(
      'src',
      /\/icons\/vscode\//
    );
    await expect.poll(() => width(file.locator('img'))).toBe(14);
    await gear.click();
    await renderer.selectOption('native');
    await close.click();
    await expect
      .poll(() =>
        width(file.locator('.node-item-label > .octicon-wrapper svg'))
      )
      .toBe(14);
    await gear.click();
    // The native renderer's first SVG sits at the label's clipping edge.
    // Measure the rendered paths, not just the (possibly clipped) icon box.
    await size.press('End');
    await close.click();
    await panel.screenshot({ path: info.outputPath('native-xl-geometry.png') });
    for (const row of [file, panel.locator('.node-item[title="README.md"]')]) {
      const glyph = row.locator('.node-item-label > .octicon-wrapper svg');
      await expect.poll(() => width(glyph)).toBe(20);
      const paths = await glyph.evaluate((el) => {
        const label = el.closest('.node-item-label')!.getBoundingClientRect();
        return Array.from(el.querySelectorAll('path'), (path) => {
          const box = path.getBoundingClientRect();
          return {
            width: box.width,
            height: box.height,
            insets: [
              box.left - label.left,
              label.right - box.right,
              box.top - label.top,
              label.bottom - box.bottom,
            ],
          };
        });
      });
      expect(paths.length).toBeGreaterThan(0);
      for (const path of paths) {
        expect(path.width).toBeGreaterThan(0);
        expect(path.height).toBeGreaterThan(0);
        expect(Math.min(...path.insets)).toBeGreaterThanOrEqual(-0.02);
      }
    }
    await gear.click();
    await size.press('Home');
    await renderer.selectOption('material');
    await pack.press('Home');
    await expect(pack).toHaveValue('inherit');
    await expect(site.getByRole('combobox', { name: 'Icon Pack' })).toHaveText(
      'React'
    );
    await page.reload();
    await expect(folder.locator('img')).toHaveAttribute(
      'src',
      /folder-react-components\.svg$/
    );
    await expect.poll(() => width(folder.locator('img'))).toBe(14);
    // A legacy stored empty pack cannot be created through the normal picker.
    // Seed only that preference in this disposable extension profile.
    await options.evaluate(() =>
      (
        globalThis as typeof globalThis & { chrome: typeof Browser }
      ).chrome.storage.sync.set({ 'github.com:iconPack': '' })
    );
    await page.reload();
    const store = panel.locator('.node-item[title="store"] img');
    await expect(store).toHaveAttribute('src', /folder-store\.svg$/);
    const storeAsset = await store.getAttribute('src');
    await gear.click();
    await expect(
      section.getByRole('img', { name: 'store icon', exact: true })
    ).toHaveAttribute('src', storeAsset!);
    await expect(pack.locator('option:checked')).toHaveText('Theme default');
    await expect(site.getByRole('combobox', { name: 'Icon Pack' })).toHaveText(
      'Theme default'
    );
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});
