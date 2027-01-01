import path from 'node:path';
import { chromium, expect, test } from '@playwright/test';
import type Browser from 'webextension-polyfill';
import { makeAppearanceFaultBundle } from './appearance-fault';
import { nativeIcon } from './native-icons';
import { checkFloatingSettingsConsole, checkGroupedSettings } from './grouped-settings';
import { readBorderContrast, readSurfacePixel } from './surface-color';

const bundle = path.resolve(__dirname, '../dist/chrome-edge');
const src = 'https://github.com/acme/demo/tree/main';
const symlinks = ['shortcut.py', 'bound.py', 'alias.d.ts', 'single.ts', 'Caddyfile', 'Makefile'];
const apiTreeEntry = (name: string, i: number) => ({
  path: name,
  mode: i < 2 ? '040000' : symlinks.includes(name) ? '120000' : '100644',
  type: i < 2 ? 'tree' : 'blob',
  sha: (i + 1).toString(16).padStart(40, '0'),
  url: 'https://api.github.com/fixture/' + i,
});
const tree = [
  'src', 'src/components', 'src/components/Button.tsx', 'sample.py', 'sample.toml', ...symlinks,
].map(apiTreeEntry);
// These are the rendered design values, independent of production theme tokens.
const whitePalettes = [
  { id: 'light-snow', label: 'Snow', surface: [241, 247, 253, 255], card: [251, 253, 255, 255] },
  { id: 'light-paper', label: 'Paper', surface: [246, 237, 220, 255], card: [255, 250, 240, 255] },
] as const;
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
        return route.fulfill({
          contentType: 'text/html',
          body: doc.replace('data-color-mode="light"', 'data-color-mode="auto"').replace(
            '<main>',
            '<main>' + ['constructor', 'sample.toml'].map(name =>
              `<div class="react-directory-filename-column"><svg class="octicon-file"></svg><a href="/acme/demo/blob/main/${name}">${name}</a></div>`
            ).join('') + '<div class="react-directory-filename-column"><svg class="octicon-file-directory-open-fill"></svg><a href="/acme/demo/tree/main/jinja">jinja</a></div>'
          ),
        });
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
        return json({
          sha: '0'.repeat(40), truncated: false,
          // Short names isolate overflow from the hidden controls, while enough
          // entries make an accidental page scroll remove the menu's anchor.
          tree: [...tree, ...Array.from({ length: 64 }, (_, i) =>
            apiTreeEntry('z' + i + '.txt', tree.length + i))],
        });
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
        'github.com:fileIconBindings': {
          'BOUND.PY': 'json', '*.ts': 'typescript', '**.D.TS': 'javascript',
          // biome-ignore lint/style/useNamingConvention: exact mixed-case Git filename
          Caddyfile: 'json',
        },
      });
    });
    const page = await context.newPage();
    // In dark mode the first native row is a real file named "constructor",
    // not an association inherited from the ordinary manifest objects.
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto(
      src +
        '?treeglyph-config-sidebarToggleMode=%22persistent%22&treeglyph-config-intelligentToggle=true&treeglyph-config-deferToNativeFileTree=false&treeglyph-config-focusSearchInputShortcut=%22alt%2Bk%22&treeglyph-config-shortcut=%22alt%2Bj%22'
    );
    const folder = page.locator(
      '#treeglyph-root a.node-item[title="src/components"]'
    );
    const slot = folder.locator('img[data-treeglyph-material-icon]');
    await expect(page.locator('.react-directory-filename-column [data-treeglyph-icons-filename="constructor"]')).toHaveAttribute('data-treeglyph-icons-iconname', 'file.svg');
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
    const nativeToml = page.locator('.react-directory-filename-column [data-treeglyph-icons-filename="sample.toml"]');
    const sidebarToml = page.locator('#treeglyph-root a.node-item[title="sample.toml"] img[data-treeglyph-material-icon]');
    const expandedHostFolder = page.locator('.react-directory-filename-column [data-treeglyph-icons-filename="jinja"]');
    // The host follows OS appearance; the user's independent sidebar stays dark.
    for (const [mode, asset] of [['light', 'toml_light.svg'], ['dark', 'toml.svg']] as const) {
      await page.emulateMedia({ colorScheme: mode });
      await expect(nativeToml).toHaveAttribute('data-treeglyph-icons-iconname', asset);
      await expect(expandedHostFolder).toHaveAttribute('data-treeglyph-icons-iconname', mode === 'light' ? 'folder-jinja-open_light.svg' : 'folder-jinja-open.svg');
      await expect(sidebarToml).toHaveAttribute('src', base + '/toml.svg');
    }
    const symlink = page.locator('#treeglyph-root a.node-item[title="shortcut.py"] img[data-treeglyph-material-icon]');
    await expect(symlink).toHaveAttribute('src', base + '/folder-symlink.svg');
    for (const [name, asset] of [
      ['bound.py', 'json.svg'], ['Caddyfile', 'json.svg'], // explicit case-folded names
      ['single.ts', 'typescript.svg'], ['alias.d.ts', 'javascript.svg'], // longest explicit suffix
      ['Makefile', 'folder-symlink.svg'], // stock filename alone is not a binding
    ]) {
      const bound = page.locator(`#treeglyph-root a.node-item[title="${name}"] img[data-treeglyph-material-icon]`);
      await expect(bound).toHaveAttribute('src', base + '/' + asset);
    }
    // Without hovering, enter the tree from its search box, then tab from its
    // selected row onto its own actions button. No row should navigate or open.
    const menuButton = folder.getByRole('button', { name: 'More actions' });
    await page.keyboard.press('Alt+k');
    await expect(page.getByRole('textbox', { name: 'Search files' })).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(folder).toHaveClass(/focused/);
    await expect(menuButton).toHaveCSS('opacity', '1');
    await page.getByRole('button', { name: 'main', exact: true }).click();
    await expect(menuButton).toHaveCSS('opacity', '0'); // No permanent toolbar on blur.
    await expect(menuButton).toHaveCSS('pointer-events', 'none');
    const scrollport = page.locator('#treeglyph-root .file-explorer .files > [tabindex="-1"]');
    const dimensions = await scrollport.evaluate(el => ({
      horizontal: el.scrollWidth - el.clientWidth, vertical: el.scrollHeight - el.clientHeight,
    }));
    expect(dimensions.vertical).toBeGreaterThan(100);
    expect.soft(dimensions.horizontal).toBe(0);
    await page.keyboard.press('Alt+k');
    await expect(page.getByRole('textbox', { name: 'Search files' })).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(menuButton).toHaveCSS('opacity', '1');
    // Arrow traversal focuses the tree container. Walk the browser's real tab
    // sequence to the row rather than forcing DOM focus onto the hidden anchor.
    for (let i = 0; i < 8 && !(await folder.evaluate(el => el === document.activeElement)); i++)
      await page.keyboard.press('Tab');
    await expect(folder).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(menuButton).toBeFocused();
    const before = page.url();
    await page.keyboard.press('ArrowDown');
    const copyLink = page.getByText('Copy link', { exact: true });
    await expect(copyLink).toBeVisible();
    await expect(page.locator(':focus')).toHaveText('Copy permalink');
    await page.keyboard.press('ArrowDown');
    await expect(page.locator(':focus')).toHaveText('Copy link');
    // Chromium applies default key scrolling asynchronously. Sample across
    // rendering frames, not immediately after dispatch, to catch that scroll.
    const settledScrollTop = () => scrollport.evaluate(async el => {
      for (let i = 0; i < 6; i++) await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      return el.scrollTop;
    });
    const beforeMenuKeys = await settledScrollTop();
    for (const key of ['Space', 'PageDown']) {
      await page.keyboard.press(key);
      expect(await settledScrollTop()).toBe(beforeMenuKeys);
      await expect(page.locator(':focus')).toHaveText('Copy link');
    }
    // Keep configured sidebar shortcuts outside the open menu's focus trap.
    // They still work after dismissal (exercised below).
    const wrapper = page.locator('#treeglyph-root .treeglyph-side-bar-body-wrapper');
    for (const shortcut of ['Alt+j', 'Alt+k']) {
      await page.keyboard.press(shortcut);
      await expect(wrapper).not.toHaveClass(/collapsed/);
      await expect(copyLink).toBeVisible();
      await expect(page.locator(':focus')).toHaveText('Copy link');
    }
    await expect(folder).toHaveClass(/focused/);
    await page.keyboard.press('Escape');
    await expect(copyLink).toHaveCount(0);
    await expect(menuButton).toBeFocused();
    // Space still activates the native trigger button outside the open overlay.
    await page.keyboard.press('Space');
    await expect(copyLink).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menuButton).toBeFocused();
    await expect(page).toHaveURL(before);
    await expect(folder).toHaveAttribute('aria-expanded', 'false');
    await page.keyboard.press('Shift+Tab');
    await expect(folder).toBeFocused();
    const chevron = folder.locator('.node-item-disclosure svg');
    await expect(folder).toHaveAttribute('aria-expanded', 'false');
    await expect(chevron).toHaveAttribute('aria-hidden', 'true');
    await expect(chevron).toHaveCSS('stroke-linecap', 'round');
    await expect(chevron).toHaveCSS('transform', 'none');
    await folder.click();
    await expect(slot).toHaveAttribute('src', base + '/folder-images-open.svg');
    await expect(
      page.locator(
        '#treeglyph-root .node-item[title="src/components/Button.tsx"]'
      )
    ).toBeVisible();
    await expect(folder).toHaveAttribute('aria-expanded', 'true');
    await expect(chevron).toHaveCSS('transform', 'matrix(0, 1, -1, 0, 0, 0)');
    await page.keyboard.press('ArrowLeft');
    await expect(folder).toHaveAttribute('aria-expanded', 'false');
    await page.keyboard.press('ArrowRight');
    await expect(folder).toHaveAttribute('aria-expanded', 'true');
    await expect(slot).toHaveAttribute('src', base + '/folder-images-open.svg');
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.keyboard.press('Alt+k');
    await expect(page.getByRole('textbox', { name: 'Search files' })).toBeFocused();
    await expect(page.getByRole('region', { name: 'TreeGlyph settings' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    // Collapse with the settings page open, then reopen by keyboard. The
    // requested file-tree focus must land in the now-interactive explorer.
    await page.keyboard.press('Alt+j');
    await expect(wrapper).toHaveClass(/collapsed/);
    await page.keyboard.press('Alt+j');
    await expect(wrapper).not.toHaveClass(/collapsed/);
    await expect(wrapper.locator('.file-explorer')).toBeFocused();
    await expect(page.getByRole('region', { name: 'TreeGlyph settings' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    const mode = page.getByLabel('File icons', { exact: true });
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
      .getByRole('button', { name: 'Customize icon bindings' })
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

    // PageUp is vacuous at the first row. From Search, ArrowUp selects the
    // last file and scrolls it into view, giving its menu room to scroll back.
    await page.bringToFront(); // Back from the settings tab for real keyboard input and animation frames.
    await page.keyboard.press('Alt+k');
    await expect(page.getByRole('textbox', { name: 'Search files' })).toBeFocused();
    await page.keyboard.press('ArrowUp');
    const deepMenu = scrollport.locator('.node-item.focused').getByRole('button', { name: 'More actions' });
    await deepMenu.click();
    await expect(page.locator(':focus')).toHaveText('Copy permalink');
    await page.keyboard.press('ArrowDown');
    await expect(page.locator(':focus')).toHaveText('Copy link');
    const scrolledTop = await settledScrollTop();
    expect(scrolledTop).toBeGreaterThan(0);
    await page.keyboard.press('PageUp');
    expect(await settledScrollTop()).toBe(scrolledTop);
    await expect(deepMenu).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator(':focus')).toHaveText('Copy link');

    expect(
      context.serviceWorkers().map((w) => new URL(w.url()).hostname)
    ).toEqual([new URL(base).hostname]);
  } finally {
    await context.close();
  }
});

test('a usable inset panel replaces only the native code tree, never the listing or review controls', async () => {
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: [
      '--no-proxy-server',
      '--disable-sync',
      '--disable-background-networking',
      '--host-resolver-rules=MAP * ~NOTFOUND',
      '--disable-extensions-except=' + bundle,
      '--load-extension=' + bundle,
    ],
    viewport: { width: 1280, height: 800 },
  });
  context.setDefaultTimeout(5000);
  const url = 'https://github.com/acme/demo/blob/main/sample.py';
  // Distinct host margins make a mistaken left-side override observable too.
  const markup = doc.replace('</head>', '<style>body{margin:0}.container-xl{max-width:1280px;margin-inline:8px 12px}</style></head>')
    .replace('<main>', '<main class="container-xl">').replace(
    '</main>',
    `
    <react-app app-name="code-view">
      <div id="repos-file-tree-sidebar"><nav id="repos-file-tree">Native files</nav></div>
      <section id="repos-split-pane-content"><button aria-controls="repos-file-tree">Files</button><article>Native source</article></section>
    </react-app>
    <file-tree data-target="diff-layout.fileTree">PR files</file-tree>
    <button aria-controls="repos-file-tree">Unrelated control</button>
    </main>`
  );
  let allowTree!: () => void;
  const gate = new Promise<void>((resolve) => {
    allowTree = resolve;
  });
  let deny = false;
  try {
    await context.route(/^https?:\/\//, async (route) => {
      const u = new URL(route.request().url());
      if (u.origin === 'https://github.com')
        return route.fulfill({ contentType: 'text/html', body: markup });
      if (u.origin !== 'https://api.github.com') return route.abort();
      const json = (data: unknown, status = 200) =>
        route.fulfill({
          status,
          contentType: 'application/json',
          headers: { 'access-control-allow-origin': '*' },
          body: JSON.stringify(data),
        });
      if (u.pathname === '/repos/acme/demo')
        // biome-ignore lint/style/useNamingConvention: the fixture mirrors GitHub's API.
        return json({ default_branch: 'main' });
      if (u.pathname === '/repos/acme/demo/git/trees/main') {
        await gate;
        return deny
          ? json({ message: 'Not Found' }, 404)
          : json({ sha: '0'.repeat(40), tree, truncated: false });
      }
      return route.abort();
    });
    const worker =
      context.serviceWorkers()[0] ??
      (await context.waitForEvent('serviceworker'));
    const options = await context.newPage();
    await options.goto(new URL('/options.html', worker.url()).href);
    const page = await context.newPage();
    await page.goto(url);
    const panel = page.locator(
      '#treeglyph-root .treeglyph-side-bar-body-wrapper'
    );
    const native = page.locator('#repos-file-tree-sidebar');
    const shell = page
      .locator('react-app')
      .filter({ has: page.locator('#repos-file-tree-sidebar') });
    const handle = page.locator('.treeglyph-toggle-show-button');
    const cog = page.getByRole('button', { name: 'Settings', exact: true });
    await expect(native).toBeVisible();
    await expect(panel).toHaveClass(/placement-right/);
    await handle.hover();
    await expect(panel).not.toHaveClass(/collapsed/);
    await expect(native).toBeVisible(); // Open, but the replacement is still loading.
    allowTree();
    await expect(panel.locator('.node-item').first()).toBeVisible();
    await expect(native).toBeHidden();
    await expect(
      shell.getByRole('button', { name: 'Files', includeHidden: true })
    ).toBeHidden();
    await expect(page.getByText('Native source')).toBeVisible();
    await expect(page.getByText('PR files')).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Unrelated control' })
    ).toBeVisible();
    await expect(cog).toHaveCount(1);
    await expect(page.locator('.treeglyph-pick-binding')).toHaveCount(0);
    const geometry = () =>
      panel.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const css = getComputedStyle(el);
        return {
          top: r.top,
          bottom: innerHeight - r.bottom,
          left: r.left,
          right: document.documentElement.clientWidth - r.right,
          radius: parseFloat(css.borderRadius),
          shadow: css.boxShadow,
          width: r.width,
        };
      });
    await expect
      .poll(async () => {
        const r = await geometry();
        return Math.abs(r.right - r.top);
      })
      .toBeLessThan(0.1);
    let box = await geometry();
    expect(box.top).toBeGreaterThanOrEqual(8);
    expect(box.bottom).toBeCloseTo(box.top);
    expect(box.right).toBeCloseTo(box.top);
    expect(box.radius).toBeGreaterThan(0);
    expect(box.shadow).not.toBe('none');
    const surface = panel.locator('.treeglyph-side-bar-body');
    const root = page.locator('#treeglyph-root');
    await page.emulateMedia({ colorScheme: 'light' });
    await expect(root).toHaveAttribute('data-treeglyph-scheme', 'dark');
    await expect.poll(() => surface.evaluate(readSurfacePixel)).toEqual([22, 27, 34, 255]);
    // The host fixture is transparent: it must not pass as an opaque black panel.
    expect(await page.locator('main').evaluate(readSurfacePixel)).toEqual([0, 0, 0, 0]);
    await expect(page.locator('html')).toHaveAttribute('data-color-mode', 'light');
    await expect(options.locator('html')).toHaveAttribute('data-treeglyph-scheme', 'dark');
    // Simulate GitHub changing its accessible dark palette, not its selected mode.
    await page.locator('html').evaluate((el) => { el.dataset.darkTheme = 'dark_high_contrast'; });
    await expect(root).toHaveAttribute('data-treeglyph-scheme', 'dark_high_contrast');
    await page.locator('html').evaluate((el) => { delete el.dataset.darkTheme; });
    await expect(root).toHaveAttribute('data-treeglyph-scheme', 'dark');
    // Only the extension page can read its prior MUI setting. Publishing its
    // device-local fallback must also update a sidebar that's already mounted.
    await options.evaluate(() => localStorage.setItem('mui-mode', 'light'));
    await options.reload();
    await expect(root).toHaveAttribute('data-treeglyph-scheme', 'light');
    await expect(native).toBeHidden();
    // Record a real shortcut without a URL config override (which disables
    // saving settings and would invalidate the reload assertions below).
    await cog.click();
    const shortcutSettings = panel.getByRole('region', { name: 'TreeGlyph settings' });
    await shortcutSettings.locator('summary').filter({ hasText: 'PR review & shortcuts' }).click();
    const focusShortcut = shortcutSettings.getByLabel('Focus search shortcut', { exact: true });
    // An open settings editor is a sibling of the tree, not part of Search.
    // Record a shortcut with the pointer outside, then save it by keyboard.
    await focusShortcut.click();
    await page.mouse.move(2, 2);
    await page.waitForTimeout(850);
    await expect(panel).not.toHaveClass(/collapsed/);
    await expect(focusShortcut).toBeFocused();
    await page.keyboard.press('Alt+k');
    const shortcutControl = shortcutSettings.locator('.settings-shortcut').filter({ hasText: 'Focus search shortcut' });
    const saveShortcut = shortcutControl.getByRole('button', { name: 'Save', exact: true });
    await page.keyboard.press('Tab');
    await expect(saveShortcut).toBeFocused();
    await saveShortcut.hover();
    await page.mouse.move(2, 2);
    await page.waitForTimeout(850);
    await expect(saveShortcut).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(shortcutControl.getByRole('button', { name: 'Clear', exact: true })).toBeEnabled();
    await shortcutSettings.getByRole('button', { name: 'Close settings' }).click();
    await expect(native).toBeHidden();
    // A real, brief pointer excursion must not dismiss the floating panel.
    // These waits deliberately measure the grace period, not rendering speed.
    await surface.hover();
    await page.mouse.move(2, 2);
    await page.waitForTimeout(200);
    await expect(panel).not.toHaveClass(/collapsed/);
    await expect(native).toBeHidden();
    await surface.hover();
    await page.waitForTimeout(850);
    await expect(panel).not.toHaveClass(/collapsed/);
    await expect(native).toBeHidden();
    // A user who explicitly focuses search after leaving must not have the
    // previous pointer timer close the panel underneath their keyboard focus.
    await page.mouse.move(2, 2);
    await page.keyboard.press('Alt+k');
    const search = panel.getByRole('textbox', { name: 'Search files' });
    await expect(search).toBeFocused();
    await page.waitForTimeout(850);
    await expect(panel).not.toHaveClass(/collapsed/);
    await expect(search).toBeFocused();
    await expect(native).toBeHidden();
    // Normal keyboard navigation into the still-visible float must also
    // supersede a pending pointer exit, without disabling a later fresh exit.
    await surface.hover();
    const hostControl = page.getByRole('button', { name: 'Unrelated control' });
    await hostControl.click();
    await expect(hostControl).toBeFocused();
    await page.keyboard.press('Tab');
    const pinControl = panel.getByRole('button', { name: 'Toggle sidebar dock mode between float and persistent' });
    await expect(pinControl).toBeFocused();
    await page.waitForTimeout(850);
    await expect(panel).not.toHaveClass(/collapsed/);
    await expect(pinControl).toBeFocused();
    await expect(native).toBeHidden();
    // Observe the first painted collapse frame, not a sleep inside a 160 ms
    // window. Keyboard/pointer ownership and native restoration change immediately.
    for (const motion of ['no-preference', 'reduce'] as const) {
      await page.emulateMedia({ reducedMotion: motion });
      await surface.hover();
      await panel.evaluate((element) => {
        const el = element as HTMLElement;
        delete el.dataset.testExit;
        const listener = new MutationObserver(() => {
          if (!el.classList.contains('collapsed')) return;
          const style = getComputedStyle(el);
          const nativeBox = document.querySelector('#repos-file-tree')?.getBoundingClientRect();
          el.dataset.testExit = JSON.stringify([style.visibility, style.pointerEvents,
            el.inert, Boolean(nativeBox?.width && nativeBox.height)]);
          listener.disconnect();
        });
        listener.observe(el, { attributes: true, attributeFilter: ['class'] });
      });
      await page.mouse.move(2, 2);
      // A fresh exit after re-entry must start a new grace period, then dismiss.
      await page.waitForTimeout(200);
      await expect(panel).not.toHaveClass(/collapsed/);
      await expect(native).toBeHidden();
      await expect(panel).toHaveAttribute('data-test-exit', JSON.stringify([
        motion === 'reduce' ? 'hidden' : 'visible', 'none', true, true,
      ]));
      await expect(panel).toBeHidden();
      expect(await panel.evaluate((el) => el.getBoundingClientRect().left >= document.documentElement.clientWidth)).toBe(true);
      await handle.hover();
      await expect(panel.locator('.node-item').first()).toBeVisible();
      await expect(native).toBeHidden();
    }
    await checkFloatingSettingsConsole(page, panel);
    // Keep an actual open pinned panel while exercising settings and resize.
    await panel
      .getByRole('button', {
        name: 'Toggle sidebar dock mode between float and persistent',
      })
      .click();
    await expect(panel).toHaveClass(/toggle-mode-persistent/);
    const filesCanvas = panel.locator('.file-explorer .files');
    // The short pinned light tree has empty space below its virtualized rows.
    // The whole viewport, not just individual rows, must use the same canvas.
    await expect.poll(() => filesCanvas.evaluate(readSurfacePixel)).toEqual([255, 255, 255, 255]);
    const container = page.locator('main.container-xl');
    await page.setViewportSize({ width: 1920, height: 800 });
    await expect(page.locator('html')).toHaveAttribute('data-with-treeglyph-spacing', 'right');
    const wide = await geometry();
    const margin = (1920 - 1280 - wide.width - 2 * wide.right) / 2;
    expect(margin).toBeGreaterThan(100);
    await expect(container).toHaveCSS('margin-left', margin + 'px');
    await expect(container).toHaveCSS('margin-right', margin + 'px');
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(container).toHaveCSS('margin-left', '0px');
    await expect(container).toHaveCSS('margin-right', '0px');
    await cog.click();
    await expect(cog).toHaveCount(1);
    await expect(cog).toHaveAttribute('aria-expanded', 'true');
    // Settings makes the replacement navigation inert. The host tree and
    // its opener must remain usable until TreeGlyph's file view is restored.
    await expect(native).toBeVisible();
    await expect(shell.getByRole('button', { name: 'Files' })).toBeVisible();
    await expect(page.getByText('PR files')).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Close settings' })
    ).toBeFocused();
    await checkGroupedSettings(page, panel);
    const appearance = page.getByLabel('Theme', { exact: true });
    const optionsAppearance = options.getByLabel('TreeGlyph appearance', { exact: true });
    await expect(appearance).toHaveValue('light');
    await appearance.selectOption('system');
    await expect(root).toHaveAttribute('data-treeglyph-scheme', 'light');
    await expect(optionsAppearance).toHaveValue('system');
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect(root).toHaveAttribute('data-treeglyph-scheme', 'dark');
    await optionsAppearance.selectOption('light');
    await expect(appearance).toHaveValue('light');
    await expect.poll(() => surface.evaluate(readSurfacePixel)).toEqual([246, 248, 250, 255]);
    // Operate the native select with its keyboard typeahead. The GitHub page
    // remains Light; the sidebar's TOML glyph follows its own chosen surface.
    for (const { id, label, surface: expected, card } of whitePalettes) {
      await appearance.focus();
      await appearance.press(label[0]);
      await expect(appearance).toHaveValue(id);
      await expect(optionsAppearance).toHaveValue(id);
      await expect.poll(() => surface.evaluate(readSurfacePixel)).toEqual(expected);
      await expect(appearance).toBeFocused();
      await page.getByRole('button', { name: 'Close settings' }).click();
      await expect(native).toBeHidden();
      await expect.poll(() => filesCanvas.evaluate(readSurfacePixel)).toEqual(card);
      await expect(panel.locator('.node-item[title="sample.toml"] img')).toHaveAttribute('src', /\/toml_light\.svg$/);
      const row = panel.locator('.node-item[title="sample.toml"]');
      await row.hover();
      const more = row.getByRole('button', { name: 'More actions' });
      await more.hover();
      await page.mouse.down();
      try {
        await expect(more).toHaveCSS('background-color', id === 'light-snow' ? 'rgb(216, 234, 249)' : 'rgb(236, 222, 198)');
      } finally {
        await row.hover(); // release outside the action so it does not open its menu
        await page.mouse.up();
      }
      await expect(page.locator('html')).toHaveAttribute('data-color-mode', 'light');
      await cog.click();
    }
    await optionsAppearance.selectOption('dark-void');
    await expect(appearance).toHaveValue('dark-void');
    await expect(root).toHaveAttribute('data-treeglyph-scheme', 'dark-void');
    await expect.poll(() => surface.evaluate(readSurfacePixel)).toEqual([16, 16, 20, 255]);
    await page.getByRole('button', { name: 'Close settings' }).click();
    await expect.poll(() => filesCanvas.evaluate(readSurfacePixel)).toEqual([25, 24, 32, 255]);
    await expect(panel).toHaveCSS('border-radius', '18px');
    await expect.poll(() => panel.locator('.search-input').evaluate(readBorderContrast)).toBeGreaterThanOrEqual(3);
    await expect(panel).toHaveCSS('border-top-color', 'rgb(53, 50, 61)'); // Decorative shell remains soft.
    await expect(panel.locator('.branch-name')).toHaveCSS('background-color', 'rgb(48, 40, 61)');
    await expect(panel.locator('.branch-name')).toHaveCSS('color', 'rgb(203, 166, 247)');
    await expect(panel.locator('.node-item[title="sample.toml"] img')).toHaveAttribute('src', /\/toml\.svg$/);
    await expect(page.locator('html')).toHaveAttribute('data-color-mode', 'light');
    await cog.click();
    await optionsAppearance.selectOption('light');
    await expect(page.locator('html')).toHaveAttribute('data-color-mode', 'light');
    await page.getByRole('radio', { name: 'Left', exact: true }).check();
    await page.getByRole('button', { name: 'Close settings' }).click();
    await expect(panel).toHaveClass(/placement-left/);
    await expect(container).toHaveCSS('margin-left', '8px');
    await expect(container).toHaveCSS('margin-right', '12px');
    await expect(cog).toHaveAttribute('aria-expanded', 'false');
    await expect(cog).toBeFocused();
    await page.setViewportSize({ width: 360, height: 420 });
    box = await geometry();
    expect(box.left).toBeGreaterThanOrEqual(8);
    expect(box.width + 2 * box.left).toBeLessThanOrEqual(360);
    expect(box.bottom).toBeCloseTo(box.top);
    await expect(cog).toBeInViewport();
    await page.reload();
    await expect(panel).toHaveClass(/placement-left/); // saved explicit placement survives
    await expect(root).toHaveAttribute('data-treeglyph-scheme', 'light'); // saved, even with a dark OS
    await expect(panel.locator('.node-item').first()).toBeVisible();
    await expect(native).toBeHidden();
    await panel
      .getByRole('button', { name: 'Collapse sidebar', exact: true })
      .click();
    await expect(native).toBeVisible();
    await expect(shell.getByRole('button', { name: 'Files' })).toBeVisible();
    // A native pane hidden by GitHub itself must stay hidden on restoration.
    await native.evaluate((el) => {
      el.hidden = true;
    });
    await handle.click();
    await expect(panel).not.toHaveClass(/collapsed/);
    await panel
      .getByRole('button', { name: 'Collapse sidebar', exact: true })
      .click();
    await expect(native).toBeHidden();
    await native.evaluate((el) => {
      el.hidden = false;
    });
    await handle.click();
    // Actual SPA replacement with a new shell, new pane and new controls.
    // A nested PR root can reuse the control name but is never ours to hide.
    await shell.evaluate((el) => {
      const next = document.createElement('react-app');
      next.setAttribute('app-name', 'react-code-view');
      next.innerHTML = '<div id="repos-file-tree-sidebar"><nav id="repos-file-tree">New native files</nav></div>' +
        '<button aria-controls="repos-file-tree">Files</button><article>Replacement source</article>' +
        '<react-app app-name="pull-request"><button aria-controls="repos-file-tree">Review navigation</button></react-app>';
      el.replaceWith(next);
    });
    await expect(native).toContainText('New native files');
    await expect(native).toBeHidden();
    await expect(page.getByText('Replacement source')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Review navigation' })).toBeVisible();
    await shell.evaluate((el) => el.setAttribute('app-name', 'pull-request'));
    await expect(native).toBeVisible();
    await shell.evaluate((el) => el.setAttribute('app-name', 'code-view'));
    await expect(native).toBeHidden();
    await panel.getByRole('button', { name: 'Collapse sidebar', exact: true }).click();
    await expect(native).toBeVisible();
    await handle.click();
    await expect(native).toBeHidden();
    // Click into Search *before* leaving. Keyboard input must still reach it
    // past the grace period, without a new focus event or a pointer re-entry.
    // Restore a desktop viewport so the host control beside the panel is clickable.
    await page.setViewportSize({ width: 1280, height: 800 });
    const floatConfig = new URLSearchParams({
      'treeglyph-config-sidebarToggleMode': '"float"', 'treeglyph-config-sidebarPlacement': '"right"',
      'treeglyph-config-shortcut': '"alt+j"', 'treeglyph-config-intelligentToggle': 'false',
    });
    await page.goto(url + '?' + floatConfig);
    await handle.hover();
    await search.click();
    await page.keyboard.type('sam');
    await page.mouse.move(2, 2);
    await page.keyboard.type('p');
    await page.waitForTimeout(850);
    await page.keyboard.type('le');
    await expect(panel).not.toHaveClass(/collapsed/);
    await expect(search).toBeFocused();
    await expect(search).toHaveValue('sample');
    await expect(native).toBeHidden();

    // Transferring from the query to its results is still active keyboard
    // navigation. A fresh pointer exit must not take away the next ArrowDown.
    const explorer = panel.locator('.file-explorer');
    const results = explorer.locator('a.node-item');
    await expect(results).toHaveCount(2);
    await page.keyboard.press('ArrowDown');
    await expect(results.first()).toHaveClass(/focused/);
    await surface.hover();
    await page.mouse.move(2, 2);
    await page.waitForTimeout(850);
    await expect(explorer).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(results.nth(1)).toHaveClass(/focused/);
    // The pointer is already outside. Giving focus to the host must resume
    // dismissal without requiring the user to enter and leave the panel again.
    await hostControl.click();
    await expect(panel).toBeHidden();
    await expect(hostControl).toBeFocused();
    await expect(native).toBeVisible();
    await handle.hover();
    await search.click();
    await page.keyboard.press('Alt+j'); // Explicit close, even while editing and hovered.
    await expect(panel).toHaveJSProperty('inert', true);
    await expect(native).toBeVisible();
    await page.setViewportSize({ width: 360, height: 420 });

    // The signed-in spec must force JSON null, not inherit a saved "prefer native".
    // Exercise that exact transition against this disposable profile's code page.
    await page.goto('about:blank');
    await options.evaluate(() => (globalThis as typeof globalThis & { chrome: typeof Browser }).chrome.storage.local.set({
      'platform_github.com': { sidebarToggleMode: 'persistent', intelligentToggle: null, deferToNativeFileTree: true },
    }));
    await page.goto(url);
    await expect(native).toBeVisible();
    await expect(panel).toHaveClass(/collapsed/);
    await page.goto(url + '?treeglyph-config-sidebarToggleMode=%22persistent%22&treeglyph-config-intelligentToggle=null&treeglyph-config-deferToNativeFileTree=null');
    await expect(panel.locator('.node-item').first()).toBeVisible();
    await expect(native).toBeHidden();
    deny = true;
    await page.reload();
    await expect(
      panel.getByRole('heading', { name: 'Access Denied', includeHidden: true })
    ).toBeAttached();
    await expect(native).toBeVisible();
    await expect(panel.locator('.file-explorer')).toHaveCount(0);
    await options.evaluate(() =>
      (
        globalThis as typeof globalThis & { chrome: typeof Browser }
      ).chrome.storage.local.set({ treeglyphGithubSidebar: false })
    );
    await page.reload();
    await expect(native).toBeVisible();
    await expect(page.locator('#treeglyph-root')).toHaveCount(0);
  } finally {
    allowTree();
    await context.close();
  }
});

test('TreeGlyph extension surfaces honor a previous page preference and the shared saved choice', async () => {
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: [
      '--no-proxy-server', '--disable-sync', '--disable-background-networking',
      '--host-resolver-rules=MAP * ~NOTFOUND',
      '--disable-extensions-except=' + bundle, '--load-extension=' + bundle,
    ],
    colorScheme: 'light',
  });
  try {
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    const base = worker.url().split('/').slice(0, 3).join('/');
    const options = await context.newPage();
    await options.goto(base + '/options.html');
    const choice = options.getByLabel('TreeGlyph appearance', {exact: true});
    await expect(choice).toHaveValue('dark');
    // Simulate a saved preference from the previous extension pages only.
    await options.evaluate(() => localStorage.setItem('mui-mode', 'system'));
    await options.reload();
    await expect(choice).toHaveValue('system');
    await expect(options.locator('html')).toHaveCSS('color-scheme', 'light');
    const picker = await context.newPage();
    await picker.goto(base + '/options.html#pick=file&name=README.md');
    const popup = await context.newPage();
    await popup.goto(base + '/settings-popup.html');
    for (const mode of ['dark', 'light', 'dark-void'] as const) {
      await choice.selectOption(mode);
      for (const tab of [options, popup, picker]) {
        await expect(tab.locator('html')).toHaveAttribute('data-treeglyph-scheme', mode);
        await expect(tab.locator('html')).toHaveCSS('color-scheme', mode === 'dark-void' ? 'dark' : mode);
      }
      await expect(picker.locator('body')).toHaveCSS('color-scheme', mode === 'dark-void' ? 'dark' : mode);
      if (mode === 'dark-void') {
        for (const control of [picker.getByRole('searchbox'), picker.getByRole('button', { name: 'Next', exact: true }), options.locator('.MuiOutlinedInput-notchedOutline').last()]) {
          await expect.poll(() => control.evaluate(readBorderContrast)).toBeGreaterThanOrEqual(3);
        }
      }
      if (mode === 'dark' || mode === 'dark-void') {
        const expected = mode === 'dark' ? [18, 18, 18, 255] : [16, 16, 20, 255];
        for (const tab of [options, popup]) await expect.poll(() => tab.locator('body').evaluate(readSurfacePixel)).toEqual(expected);
      }
      await picker.reload();
      await expect(picker.locator('html')).toHaveAttribute('data-treeglyph-scheme', mode);
    }
    for (const { id, label, surface, card } of whitePalettes) {
      await choice.selectOption({ label });
      for (const tab of [options, popup, picker]) {
        await expect(tab.locator('html')).toHaveAttribute('data-treeglyph-scheme', id);
        await expect(tab.locator('html')).toHaveCSS('color-scheme', 'light');
        await expect.poll(() => tab.locator('body').evaluate(readSurfacePixel)).toEqual(surface);
      }
      await expect.poll(() => picker.locator('.picker-preview').evaluate(readSurfacePixel)).toEqual(card);
      await options.reload();
      await expect(choice).toHaveValue(id);
      await expect.poll(() => options.locator('body').evaluate(readSurfacePixel)).toEqual(surface);
    }
  } finally {
    await context.close();
  }
});

test('auto mode defers to visible PR review controls by default without blocking manual or saved choices', async () => {
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: [
      '--disable-sync',
      '--disable-background-networking',
      '--no-proxy-server',
      '--host-resolver-rules=MAP * ~NOTFOUND',
      '--disable-extensions-except=' + bundle,
      '--load-extension=' + bundle,
    ],
  });
  const pr = 'https://github.com/acme/demo/pull/7/files';
  const review = doc.replace(
    '</main>',
    '<file-tree data-target="diff-layout.fileTree"><button>Changed files</button></file-tree></main>'
  );
  try {
    await context.route(/^https?:\/\//, async (route) => {
      const u = new URL(route.request().url());
      if (
        u.origin === 'https://github.com' &&
        u.pathname === '/acme/demo/pull/7/files'
      ) {
        return route.fulfill({
          contentType: 'text/html',
          body: u.searchParams.has('host-hidden')
            ? review.replace('<file-tree ', '<file-tree style="display:none" ')
            : review,
        });
      }
      if (u.origin !== 'https://api.github.com') return route.abort();
      const json = (body: unknown) =>
        route.fulfill({
          contentType: 'application/json',
          headers: { 'access-control-allow-origin': '*' },
          body: JSON.stringify(body),
        });
      if (u.pathname === '/repos/acme/demo')
        // biome-ignore lint/style/useNamingConvention: the fixture mirrors GitHub's API.
        return json({ default_branch: 'main' });
      if (u.pathname === '/repos/acme/demo/pulls/7')
        return json({ head: { ref: 'branch' }, base: { ref: 'main' } });
      if (u.pathname === '/repos/acme/demo/pulls/7/files')
        return json([
          {
            filename: 'sample.py',
            sha: 'a'.repeat(40),
            additions: 1,
            deletions: 0,
            changes: 1,
            status: 'modified',
          },
        ]);
      if (u.pathname === '/repos/acme/demo/pulls/7/comments') return json([]);
      return route.abort();
    });
    const worker =
      context.serviceWorkers()[0] ??
      (await context.waitForEvent('serviceworker'));
    const options = await context.newPage();
    await options.goto(new URL('/options.html', worker.url()).href);
    const page = await context.newPage();
    const panel = page.locator(
      '#treeglyph-root .treeglyph-side-bar-body-wrapper'
    );
    const hostControl = page.getByRole('button', { name: 'Changed files' });
    // Selecting persistent mode only: no native-tree preference in this fresh profile.
    await page.goto(
      pr + '?treeglyph-config-sidebarToggleMode=%22persistent%22'
    );
    await expect(hostControl).toBeVisible();
    await expect(panel).toHaveClass(/collapsed/);
    await page.locator('.treeglyph-toggle-show-button').click();
    await expect(panel.locator('.node-item').first()).toBeVisible();
    await expect(hostControl).toBeVisible();
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await expect(hostControl).toBeVisible();
    await page.getByRole('button', { name: 'Close settings' }).click();
    await expect(hostControl).toBeVisible();
    await page.goto(
      pr + '?host-hidden=1&treeglyph-config-sidebarToggleMode=%22persistent%22'
    );
    await expect(panel.locator('.node-item').first()).toBeVisible();
    await expect(hostControl).toBeHidden();
    // Existing explicit choices are not a migration or a forced override.
    for (const defer of [false, true]) {
      // Seed a settled preference, not a race with the previous page’s debounced writes.
      await page.goto('about:blank');
      await options.evaluate(
        (value) =>
          (
            globalThis as typeof globalThis & { chrome: typeof Browser }
          ).chrome.storage.local.set({
            'platform_github.com': {
              sidebarToggleMode: 'persistent',
              intelligentToggle: null,
              deferToNativeFileTree: value,
            },
          }),
        defer
      );
      await page.goto(pr);
      if (defer) await expect(panel).toHaveClass(/collapsed/);
      else await expect(panel.locator('.node-item').first()).toBeVisible();
      await expect(hostControl).toBeVisible();
    }
  } finally {
    await context.close();
  }
});

test('only the latest appearance save can report an error in the sidebar or Options', async () => {
  const fixture = await makeAppearanceFaultBundle(bundle);
  try {
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium', executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
      args: ['--disable-sync', '--disable-background-networking', '--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND',
        '--disable-extensions-except=' + fixture.dir, '--load-extension=' + fixture.dir],
    });
    try {
      await context.route(/^https?:\/\//, async (route) => {
        const u = new URL(route.request().url());
        if (u.origin === 'https://github.com') return route.fulfill({ contentType: 'text/html', body: doc });
        if (u.origin !== 'https://api.github.com') return route.abort();
        // biome-ignore lint/style/useNamingConvention: the fixture mirrors GitHub's API.
        if (u.pathname === '/repos/acme/demo') return route.fulfill({ json: { default_branch: 'main' } });
        if (u.pathname === '/repos/acme/demo/git/trees/main') return route.fulfill({ json: { sha: 'a'.repeat(40), tree } });
        return route.abort();
      });
      const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
      const options = await context.newPage();
      await options.goto(new URL('/options.html', worker.url()).href);
      const page = await context.newPage();
      await page.goto(src + '?treeglyph-config-sidebarToggleMode=%22persistent%22&treeglyph-config-intelligentToggle=true');
      await page.getByRole('button', { name: 'Settings', exact: true }).click();
      for (const tab of [options, page]) {
        const root = tab.locator('html');
        const field = tab.getByLabel(tab === page ? 'Theme' : 'TreeGlyph appearance', {exact: true});
        const error = tab.getByText('Could not save your appearance. Try again.', {exact: true});
        const arm = () => root.evaluate((el) => { el.dataset.testSave = 'armed'; });
        const release = async () => {
          await root.evaluate(() => { document.dispatchEvent(new Event('test-release-save')); });
          await expect(root).toHaveAttribute('data-test-save', 'rejected');
        };
        await arm();
        await field.selectOption('light-paper');
        await expect(root).toHaveAttribute('data-test-save', 'pending');
        await field.selectOption('light-snow');
        await expect(field).toHaveValue('light-snow');
        await release();
        await expect.soft(error).toHaveCount(0); // independent assertion for each UI
        await arm();
        await field.selectOption('dark');
        await expect(root).toHaveAttribute('data-test-save', 'pending');
        await release();
        await expect(error).toBeVisible(); // latest failure must still be reported
        await field.selectOption('light');
        await expect(field).toHaveValue('light');
        await expect(error).toHaveCount(0);
      }
    } finally { await context.close(); }
  } finally { await fixture.cleanup(); }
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
