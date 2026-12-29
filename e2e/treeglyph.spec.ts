import path from 'node:path';
import { chromium, expect, test } from '@playwright/test';
import type Browser from 'webextension-polyfill';
import { nativeIcon } from './native-icons';

const bundle = path.resolve(__dirname, '../dist/chrome-edge');
const src = 'https://github.com/acme/demo/tree/main';
const tree = [
  'src',
  'src/components',
  'src/components/Button.tsx',
  'sample.py',
].map((name, i) => ({
  path: name,
  mode: i < 2 ? '040000' : '100644',
  type: i < 2 ? 'tree' : 'blob',
  sha: String(i + 1).repeat(40),
  url: 'https://api.github.com/fixture/' + i,
}));
const doc =
  '<!doctype html><html lang="en" data-color-mode="light"><head><meta name="octolytics-dimension-repository_nwo" content="acme/demo"></head><body><div data-turbo-body><main><span itemprop="author"><a rel="author">acme</a></span><strong itemprop="name"><a href="/acme/demo">demo</a></strong><button id="branch-picker-repos-header-ref-selector">main</button><div class="react-directory-filename-column"><svg class="octicon-file"></svg><div><a href="/acme/demo/blob/main/sample.py">sample.py</a></div></div></main></div></body></html>';

test('one installed TreeGlyph owns native file icons, the compressed sidebar, and settings', async () => {
  // A fresh profile and synthetic GitHub/API routes: no account, token or internet.
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: [
      '--no-proxy-server',
      '--disable-extensions-except=' + bundle,
      '--load-extension=' + bundle,
      '--disable-sync',
      '--disable-background-networking',
      '--host-resolver-rules=MAP * ~NOTFOUND',
    ],
    viewport: { width: 1440, height: 950 },
  });
  try {
    await context.route(/^https?:\/\//, (route) => {
      const u = new URL(route.request().url());
      if (
        u.origin === 'https://github.com' &&
        u.pathname === '/acme/demo/tree/main'
      )
        return route.fulfill({ contentType: 'text/html', body: doc });
      const json = (data: unknown) =>
        route.fulfill({
          contentType: 'application/json',
          headers: { 'access-control-allow-origin': '*' },
          body: JSON.stringify(data),
        });
      if (
        u.origin === 'https://api.github.com' &&
        u.pathname === '/repos/acme/demo'
      )
        // biome-ignore lint/style/useNamingConvention: GitHub's API uses this exact field.
        return json({ default_branch: 'main' });
      if (
        u.origin === 'https://api.github.com' &&
        u.pathname === '/repos/acme/demo/git/trees/main'
      )
        return json({ sha: '0'.repeat(40), tree, truncated: false });
      return route.abort();
    });
    const worker =
      context.serviceWorkers()[0] ||
      (await context.waitForEvent('serviceworker'));
    const base = worker.url().split('/').slice(0, 3).join('/');
    const options = await context.newPage();
    await options.goto(base + '/options.html');
    await expect(options).toHaveTitle('TreeGlyph');
    const browser = await options.evaluate(
      () =>
        (
          globalThis as typeof globalThis & { chrome: typeof Browser }
        ).chrome.runtime.getManifest().name
    );
    expect(browser).toBe('TreeGlyph');
    // Set an explicit folder association through this single profile; check the
    // image actually decoded in the real renderer, not merely a DOM attribute.
    await options.evaluate(async () => {
      await (
        globalThis as typeof globalThis & { chrome: typeof Browser }
      ).chrome.storage.sync.set({
        'github.com:folderIconBindings': { components: 'images' },
      });
    });
    const page = await context.newPage();
    await page.goto(
      src +
        '?treeglyph-config-sidebarToggleMode=%22persistent%22&treeglyph-config-intelligentToggle=true&treeglyph-config-deferToNativeFileTree=false'
    );
    const folder = page.locator(
      '#treeglyph-root a.node-item[title="src/components"]'
    );
    const slot = folder.locator('img[data-treeglyph-material-icon]');
    await expect(folder).toBeVisible({ timeout: 20000 });
    await expect(folder).toContainText('src/components');
    await expect(folder).toHaveAttribute(
      'data-treeglyph-material-filename',
      'components'
    );
    await expect(slot).toHaveAttribute('src', base + '/folder-images.svg');
    await expect(
      page.locator(nativeIcon('img[data-treeglyph-icons="icon"]'))
    ).toHaveCount(0);
    await expect
      .poll(() =>
        slot.evaluate(
          (el: HTMLImageElement) => el.complete && el.naturalWidth > 0
        )
      )
      .toBe(true);
    await expect(
      page.locator(
        '.react-directory-filename-column [data-treeglyph-icons-filename="sample.py"]'
      )
    ).toHaveAttribute('data-treeglyph-icons-iconname', 'python.svg');
    await folder.click();
    await expect(slot).toHaveAttribute('src', base + '/folder-images-open.svg');
    await expect(
      page.locator(
        '#treeglyph-root .node-item[title="src/components/Button.tsx"]'
      )
    ).toBeVisible();
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    const mode = page.getByLabel('Icons', { exact: true });
    await expect(mode).toHaveValue('material');
    await mode.selectOption('rich');
    await page.getByRole('button', { name: 'Close settings' }).click();
    await expect(folder.locator('img.node-item-icon')).toHaveAttribute(
      'src',
      /\/icons\/vscode\/.+_opened\.svg$/
    );
    await expect(slot).toHaveCount(0);
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await mode.selectOption('material');
    await page.getByRole('button', { name: 'Close settings' }).click();
    await expect(slot).toHaveAttribute('src', base + '/folder-images-open.svg');
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    const nextOptions = context.waitForEvent('page');
    await options.close();
    await page
      .getByRole('button', { name: 'Open TreeGlyph icon settings' })
      .click();
    const linked = await nextOptions;
    await expect(linked).toHaveURL(base + '/options.html');
    await expect(linked).toHaveTitle('TreeGlyph');
    // Seed the canonical-site menu preference in this disposable extension
    // profile and reload, exactly as the menu promises. Native icons stay on.
    for (const enabled of [false, true]) {
      await linked.evaluate(
        (value) =>
          (
            globalThis as typeof globalThis & { chrome: typeof Browser }
          ).chrome.storage.local.set({ treeglyphGithubSidebar: value }),
        enabled
      );
      await page.reload();
      await expect(
        page.locator(
          nativeIcon('svg[data-treeglyph-icons-filename="sample.py"]')
        )
      ).toHaveAttribute('data-treeglyph-icons-iconname', 'python.svg');
      if (enabled)
        await expect(slot).toHaveAttribute('src', base + '/folder-images.svg');
      else await expect(page.locator('#treeglyph-root')).toHaveCount(0);
    }

    expect(
      context.serviceWorkers().map((w) => new URL(w.url()).hostname)
    ).toEqual([new URL(base).hostname]);
  } finally {
    await context.close();
  }
});

test('an image in the sidebar is valid but a native GitHub image replacement is caught', async ({
  page,
}) => {
  await page.setContent(
    '<main><svg data-treeglyph-icons="icon"></svg></main><div id="treeglyph-root"><img data-treeglyph-icons="icon"></div>'
  );
  const forbidden = page.locator(
    nativeIcon('img[data-treeglyph-icons="icon"]')
  );
  await expect(page.locator('img[data-treeglyph-icons="icon"]')).toHaveCount(1); // Old, over-broad assertion fails here.
  await expect(forbidden).toHaveCount(0);
  // Negative control: simulate an incorrect native SVG replacement.
  await page.setContent(
    '<main><img data-treeglyph-icons="icon"></main><div id="treeglyph-root"><img data-treeglyph-icons="icon"></div>'
  );
  await expect(forbidden).toHaveCount(1);
});
