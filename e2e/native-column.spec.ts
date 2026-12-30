import path from 'node:path';
import { chromium, expect, test } from '@playwright/test';

const bundle = path.resolve(__dirname, '../dist/chrome-edge');
const url = 'https://github.com/acme/demo/blob/main/README.md';
const fixture = `<!doctype html><html lang="en"><head>
  <meta name="octolytics-dimension-repository_nwo" content="acme/demo">
  <style>
    body{margin:0 9px 0 7px} header{height:100px} react-app{display:flex}
    #repos-file-tree-sidebar{width:var(--width,300px);flex:none}
    .sticky{position:sticky;top:0;height:100vh;display:flex}
    #repos-file-tree{flex:1;background:#eee} #splitter{width:12px}
    .content-wrap{flex:1;min-width:0} #repos-split-pane-content{height:1400px}
    @media(max-width:850px){#repos-file-tree-sidebar{width:0}.sticky{width:300px;position:fixed;top:100px}}
  </style></head><body><main>
  <header><span itemprop="author"><a rel="author">acme</a></span><strong itemprop="name"><a href="/acme/demo">demo</a></strong><button id="branch-picker-repos-header-ref-selector">main</button></header>
  <react-app app-name="code-view"><div id="repos-file-tree-sidebar"><div class="sticky" tabindex="0" aria-label="Files pane">
    <nav id="repos-file-tree"><a href="#file">Native code files</a></nav>
    <button id="splitter" aria-label="Widen native column" onclick="document.body.style.setProperty('--width','355px')">↔</button>
  </div></div><div class="content-wrap"><div><section id="repos-split-pane-content"><h1 id="file">File contents</h1></section></div></div></react-app>
  <file-tree data-target="diff-layout.fileTree"><button>Review navigation</button></file-tree>
  </main></body></html>`;

test('experimental native column preserves source geometry and hands the pane back', async () => {
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: ['--disable-sync', '--disable-background-networking', '--no-proxy-server',
      '--host-resolver-rules=MAP * ~NOTFOUND', '--disable-extensions-except=' + bundle, '--load-extension=' + bundle],
    viewport: { width: 1280, height: 800 },
  });
  let deny = false;
  let releaseTree!: () => void;
  const loading = new Promise<void>(resolve => { releaseTree = resolve; });
  try {
    await context.route(/^https?:\/\//, async route => {
      const u = new URL(route.request().url());
      if (u.origin === 'https://github.com') return route.fulfill({ contentType: 'text/html', body: fixture });
      if (u.origin !== 'https://api.github.com') return route.abort();
      const json = (body: unknown, status = 200) =>
        route.fulfill({ status, json: body, headers: { 'access-control-allow-origin': '*' } });
      // biome-ignore lint/style/useNamingConvention: the fixture mirrors GitHub's API.
      if (u.pathname === '/repos/acme/demo') return json({ default_branch: 'main' });
      if (u.pathname === '/repos/acme/demo/git/trees/main') {
        await loading;
        return deny ? json({ message: 'Not Found' }, 404) :
        json({ sha: '0'.repeat(40), tree: [{ path: 'README.md', mode: '100644', type: 'blob', sha: '1'.repeat(40) }], truncated: false });
      }
      return route.abort();
    });
    const page = await context.newPage();
    await page.goto(url + '?treeglyph-config-useNativeCodeColumn=true&treeglyph-config-sidebarToggleMode=%22persistent%22&treeglyph-config-intelligentToggle=false');
    const panel = page.locator('#treeglyph-root .treeglyph-side-bar-body-wrapper');
    const code = page.locator('#repos-split-pane-content');
    const native = page.getByText('Native code files', { exact: true });
    const tree = page.locator('#repos-file-tree');
    const handle = page.locator('.treeglyph-toggle-show-button');
    const review = page.getByRole('button', { name: 'Review navigation' });
    await expect(panel).toHaveClass(/collapsed/);
    await expect(native).toBeVisible();
    const sourceBounds = () => code.evaluate(e => {
      const { x, width } = e.getBoundingClientRect();
      return { x, width };
    });
    const before = await sourceBounds();
    await handle.click();
    await expect(panel).not.toHaveClass(/collapsed/);
    await expect(native).toBeVisible(); // Native navigation remains useful while loading.
    await expect.poll(sourceBounds).toEqual(before); // no extra gutter, even before data arrives
    releaseTree();
    await expect(panel.locator('a.node-item').first()).toBeVisible();
    await expect.poll(sourceBounds).toEqual(before);
    await expect(native).toBeHidden();
    await expect(review).toBeVisible();
    // GitHub reconciles attributes in-place as well as replacing entire shells.
    // Reproduce that host operation without touching any extension preference.
    await tree.evaluate(e => {
      e.removeAttribute('data-treeglyph-column-source');
      document.querySelector('[data-treeglyph-column-panel]')?.removeAttribute('data-treeglyph-column-panel');
      document.documentElement.removeAttribute('data-treeglyph-column-docked');
    });
    await expect(native).toBeHidden();
    await expect.poll(sourceBounds).toEqual(before);

    // Coordinates and available content width are the user-visible contract,
    // not the presence of a docking class or a particular implementation.
    const inset = async () => {
      const [slot, card] = await Promise.all([tree.boundingBox(), panel.boundingBox()]);
      if (!slot || !card) return false;
      const gap = card.x - slot.x;
      return gap >= 7 && Math.abs(slot.width - card.width - 2 * gap) < 1 &&
        Math.abs(card.y - Math.max(0, slot.y) - gap) < 1 &&
        Math.abs(card.y + card.height - Math.min(800, slot.y + slot.height) + gap) < 1;
    };
    await expect.poll(inset).toBe(true);
    await expect(panel.locator('.treeglyph-resize-handler')).toHaveCount(0);
    const cog = panel.getByRole('button', { name: 'Settings', exact: true });
    const pane = page.locator('.sticky');
    const splitter = page.getByRole('button', { name: 'Widen native column' });
    // Normal document Tab order: enter the replacement from GitHub's pane,
    // and leave its last control for GitHub's splitter in either direction.
    await page.locator('#branch-picker-repos-header-ref-selector').click();
    await page.keyboard.press('Tab');
    await expect(pane).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(panel.getByRole('button', { name: 'Collapse sidebar' })).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(pane).toBeFocused();
    await splitter.click();
    await page.keyboard.press('Shift+Tab');
    await expect(cog).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(splitter).toBeFocused();
    await expect.poll(sourceBounds).toEqual({ x: before.x + 55, width: before.width - 55 });
    await expect.poll(inset).toBe(true);
    await page.mouse.move(900, 600);
    await page.mouse.wheel(0, 400);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(150);
    await expect.poll(inset).toBe(true);

    await cog.click();
    const choice = panel.getByRole('checkbox', { name: /Use GitHub’s file column/ });
    await expect(choice).toBeChecked();
    await expect(native).toBeHidden();
    await choice.uncheck();
    await expect(native).toBeVisible(); // settings in ordinary floating mode
    await expect(panel).toHaveClass(/placement-right/);
    await choice.check();
    await expect(native).toBeHidden();
    await expect.poll(inset).toBe(true);
    await panel.getByRole('button', { name: 'Close settings' }).click();
    await panel.getByRole('button', { name: 'Collapse sidebar' }).click();
    await expect(native).toBeVisible();
    await expect.poll(sourceBounds).toEqual({ x: before.x + 55, width: before.width - 55 });
    await page.locator('#branch-picker-repos-header-ref-selector').click();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(native).toBeFocused(); // native focus order restored
    await handle.click();
    await expect(native).toBeHidden();
    // A Turbo shell can change without navigation. Replacing just this
    // fixture DOM is necessary to exercise same-URL replacement/teardown.
    await page.locator('#repos-file-tree-sidebar').evaluate(old => {
      const replacement = old.cloneNode(true) as HTMLElement;
      // A server-rendered replacement has no extension mount. Discard ONLY
      // the detached fixture's cloned widget, as GitHub would when rerendering.
      replacement.querySelector('#treeglyph-root')?.remove();
      old.replaceWith(replacement);
    });
    await expect(panel.locator('a.node-item').first()).toBeVisible();
    await expect(native).toBeHidden();
    await expect.poll(inset).toBe(true);
    const shell = page.locator('react-app');
    await shell.evaluate(e => e.setAttribute('app-name', 'pull-request'));
    await expect(native).toBeVisible();
    await expect(review).toBeVisible();
    await shell.evaluate(e => e.setAttribute('app-name', 'react-code-view'));
    await expect(native).toBeHidden();
    await page.setViewportSize({ width: 780, height: 800 });
    await expect(native).toBeVisible(); // overlapping mobile drawer is NOT a reserved column
    await expect(panel).toHaveClass(/placement-right/);
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(native).toBeHidden();
    deny = true;
    await page.goto(url + '?treeglyph-config-useNativeCodeColumn=true&treeglyph-config-sidebarToggleMode=%22persistent%22&treeglyph-config-intelligentToggle=true');
    await expect(panel.getByRole('heading', { name: 'Access Denied', includeHidden: true })).toBeAttached();
    await expect(native).toBeVisible();
    await expect.poll(sourceBounds).toEqual(before); // no extra gutter on permanent 404
    const recovery = page.getByRole('button', { name: 'Open TreeGlyph access settings' });
    await expect(recovery).toBeVisible();
    await page.locator('#branch-picker-repos-header-ref-selector').click();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(native).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(recovery).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(panel.getByRole('heading', { name: 'Access Token' })).toBeVisible();
    await expect.poll(sourceBounds).toEqual(before);
    await expect(native).toBeHidden();
    await panel.getByRole('button', { name: 'Close settings' }).click();
    await panel.getByRole('button', { name: 'Collapse sidebar' }).click();
    await expect(native).toBeVisible();
    await expect.poll(sourceBounds).toEqual(before);
  } finally { releaseTree(); await context.close(); }
});
