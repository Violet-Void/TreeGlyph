import path from 'node:path';
import { chromium, expect, type Page, test } from '@playwright/test';

const bundle = path.resolve(__dirname, '../dist/chrome-edge');
const url = 'https://github.com/acme/demo/blob/main/README.md';
const fixture = `<!doctype html><html lang="en"><head>
  <meta name="octolytics-dimension-repository_nwo" content="acme/demo">
  <style>
    body{margin:0 9px 0 7px} header{height:100px} react-app{display:flex}
    #repos-file-tree-sidebar{width:var(--width,300px);flex:none}
    .sticky{position:sticky;top:0;height:100vh;display:flex;z-index:1}
    #repos-file-tree{flex:1;background:#eee;min-width:0} #splitter{width:12px}
    #native-collapse{width:32px;height:32px;margin:12px;display:block}
    #repos-file-tree-sidebar[hidden]{display:none}
    .content-wrap{flex:1;min-width:0;background:white;position:relative;z-index:2} #repos-split-pane-content{height:1400px}
    @media(max-width:850px){#repos-file-tree-sidebar{width:0}.sticky{width:300px;position:fixed;top:100px}}
  </style></head><body><main>
  <header><span itemprop="author"><a rel="author">acme</a></span><strong itemprop="name"><a href="/acme/demo">demo</a></strong><button id="branch-picker-repos-header-ref-selector">main</button></header>
  <react-app app-name="code-view"><div id="repos-file-tree-sidebar"><div class="sticky" tabindex="0" aria-label="Files pane">
    <nav id="repos-file-tree"><div><button id="native-collapse" aria-label="Collapse file tree" onclick="document.getElementById('repos-file-tree-sidebar').hidden=true">←</button></div><div role="tree"><a href="#file" role="treeitem">Native code files</a></div></nav>
    <button id="splitter" aria-label="Widen native column" onclick="document.body.style.setProperty('--width','355px')">↔</button>
  </div></div><div class="content-wrap"><div><section id="repos-split-pane-content"><button aria-label="Expand file tree" onclick="document.getElementById('repos-file-tree-sidebar').hidden=false">→</button><h1 id="file">File contents</h1></section></div></div></react-app>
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
    await page.goto(url + '?treeglyph-config-useNativeCodeColumn=true&treeglyph-config-sidebarToggleMode=%22persistent%22&treeglyph-config-intelligentToggle=false&treeglyph-config-toggleButtonVerticalDistance=64');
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
    await expect(panel).toHaveClass(/placement-left/); // wait for the real split to be detected
    const before = await sourceBounds();
    const hostCollapse = page.getByRole('button', { name: 'Collapse file tree' });
    // The native button and TreeGlyph switch must both be usable. The old
    // left overlay covered the whole host button at a saved handle height of 64.
    const hostBox = await hostCollapse.boundingBox();
    if (!hostBox) throw new Error('Missing native collapse control');
    await page.mouse.click(hostBox.x + hostBox.width / 2, hostBox.y + hostBox.height / 2);
    await expect(native).toBeHidden();
    await expect(panel).toHaveClass(/collapsed/);
    await expect(panel).toHaveClass(/placement-right/);
    await expect.poll(sourceBounds).toEqual({ x: before.x - 300, width: before.width + 300 });
    await page.getByRole('button', { name: 'Expand file tree' }).click();
    await expect(native).toBeVisible();
    await expect.poll(sourceBounds).toEqual(before);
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
    const choice = panel.getByRole('switch', { name: /Use GitHub’s file column/ });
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
    await expect(hostCollapse).toBeFocused(); // native keyboard order remains intact
    await page.keyboard.press('Tab');
    await expect(handle).toBeFocused(); // switch has its own row before the file list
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
    for (const expanded of [true, false]) {
      await page.goto(url + '?treeglyph-config-useNativeCodeColumn=true&treeglyph-config-sidebarToggleMode=%22persistent%22&treeglyph-config-intelligentToggle=' + expanded);
      await expect(panel.getByRole('heading', { name: 'Access Denied', includeHidden: true })).toBeAttached();
      await expect(native).toBeVisible();
      await expect.poll(sourceBounds).toEqual(before); // no extra gutter on permanent 404
      const recovery = page.getByRole('button', { name: 'Open TreeGlyph access settings' });
      await expect(recovery).toBeVisible();
      // Hit-test near the edge: the centre can accidentally be the only
      // exposed pixel when the saved right-side handle sits under the diff.
      const bounds = await recovery.boundingBox();
      const slot = await tree.boundingBox();
      if (!bounds || !slot) throw new Error('Missing recovery hit area');
      expect(bounds.x).toBeGreaterThanOrEqual(slot.x);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(slot.x + slot.width);
      await recovery.click({ position: { x: 5, y: 20 } });
      await expect(panel.getByLabel('Access token for github.com', { exact: true })).toBeVisible();
      await panel.getByRole('button', { name: 'Close settings' }).click();
      await panel.getByRole('button', { name: 'Collapse sidebar' }).click();
      await page.locator('#branch-picker-repos-header-ref-selector').click();
      await page.keyboard.press('Tab');
      await page.keyboard.press('Tab');
      await expect(hostCollapse).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(recovery).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(panel.getByLabel('Access token for github.com', { exact: true })).toBeVisible();
      const close = panel.getByRole('button', { name: 'Close settings' });
      await expect(close).toBeFocused();
      await page.keyboard.press('Tab');
      await expect.poll(() => panel.locator('#treeglyph-sidebar-settings').evaluate(e =>
        e.contains(document.activeElement))).toBe(true);
      await expect.poll(sourceBounds).toEqual(before);
      await expect(native).toBeHidden();
      await close.click();
      await panel.getByRole('button', { name: 'Collapse sidebar' }).click();
      await expect(native).toBeVisible();
      await expect.poll(sourceBounds).toEqual(before);
    }
  } finally { releaseTree(); await context.close(); }
});

// A real tree request is denied, not a mocked sidebar state. Keep the
// ordinary Float case on the same repository with its native pane closed.
async function withDeniedTree(mode: 'persistent' | 'float', expanded: boolean, check: (page: Page) => Promise<void>) {
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium', executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: ['--disable-sync', '--disable-background-networking', '--no-proxy-server',
      '--host-resolver-rules=MAP * ~NOTFOUND', '--disable-extensions-except=' + bundle, '--load-extension=' + bundle],
    viewport: { width: 1280, height: 800 },
  });
  try {
    await context.route(/^https?:\/\//, route => {
      const u = new URL(route.request().url());
      if (u.origin === 'https://github.com') return route.fulfill({ contentType: 'text/html', body: mode === 'float'
        ? fixture.replace('<div id="repos-file-tree-sidebar">', '<div id="repos-file-tree-sidebar" hidden>') : fixture });
      if (u.origin !== 'https://api.github.com') return route.abort();
      const headers = { 'access-control-allow-origin': '*' };
      // biome-ignore lint/style/useNamingConvention: the fixture mirrors GitHub's API.
      if (u.pathname === '/repos/acme/demo') return route.fulfill({ json: { default_branch: 'main' }, headers });
      if (u.pathname === '/repos/acme/demo/git/trees/main') return route.fulfill({ status: 404, json: { message: 'Not Found' }, headers });
      return route.abort();
    });
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    // Real preferences in a disposable profile: URL-config overrides deliberately
    // disable saving, which would mask a recovery shortcut rewriting expansion.
    await worker.evaluate(value => (globalThis as typeof globalThis & { chrome: typeof import('webextension-polyfill') })
      .chrome.storage.local.set({ 'platform_github.com': value }), { useNativeCodeColumn: true, sidebarToggleMode: mode,
      intelligentToggle: expanded, shortcut: 'alt+j', focusSearchInputShortcut: 'alt+k' });
    const page = await context.newPage();
    await page.goto(url);
    await expect(page.getByRole('heading', { name: 'Access Denied', includeHidden: true })).toBeAttached();
    await check(page);
  } finally { await context.close(); }
}

for (const expanded of [false, true]) {
  test(`denied native column opens access settings by shortcut (saved expansion ${expanded})`, () =>
    withDeniedTree('persistent', expanded, async page => {
      const panel = page.locator('#treeglyph-root .treeglyph-side-bar-body-wrapper');
      const native = page.getByRole('treeitem', { name: 'Native code files' });
      const handle = page.getByRole('button', { name: 'Open TreeGlyph access settings' });
      const source = page.locator('#repos-split-pane-content');
      const dimensions = () => source.evaluate(el => {
        const { x, width } = el.getBoundingClientRect(); return { x, width };
      });
      await expect(panel).toHaveClass(/placement-left/);
      await expect(native).toBeVisible();
      const before = await dimensions();
      for (const keys of ['Alt+j', 'Alt+k']) {
        await page.locator('#branch-picker-repos-header-ref-selector').click();
        await page.keyboard.press(keys);
        await expect(panel.getByRole('button', { name: 'Close settings' })).toBeFocused();
        await expect(panel.getByLabel('Access token for github.com', { exact: true })).toBeVisible();
        await expect(native).toBeHidden();
        await expect.poll(dimensions).toEqual(before);
        await page.locator('#branch-picker-repos-header-ref-selector').click();
        await page.keyboard.press('Alt+k'); // already open; re-enter rather than target missing files
        await expect(panel.getByRole('button', { name: 'Close settings' })).toBeFocused();
        await page.keyboard.press('Alt+j');
        await expect(handle).toBeFocused();
        await expect(native).toBeVisible();
        await expect.poll(dimensions).toEqual(before);
      }
    }));
}

test('denied ordinary Float handle advertises the hover panel, with settings still available from the gear', () =>
  withDeniedTree('float', false, async page => {
    const panel = page.locator('#treeglyph-root .treeglyph-side-bar-body-wrapper');
    const handle = page.locator('.treeglyph-toggle-show-button');
    const host = page.locator('#branch-picker-repos-header-ref-selector');
    await expect(panel).toHaveClass(/placement-right/);
    await expect(page.getByText('Native code files', { exact: true })).toBeHidden();
    await expect(handle).toHaveAttribute('title', 'TreeGlyph (draggable)');
    await host.click();
    await handle.hover();
    await expect(panel.getByRole('heading', { name: 'Access Denied' })).toBeVisible();
    await expect(host).toBeFocused(); // Hovering does not steal focus or enter settings.
    await panel.getByRole('button', { name: 'Settings', exact: true }).click();
    await expect(panel.getByLabel('Access token for github.com', { exact: true })).toBeVisible();
  }));

test('ordinary access settings preserve a transient pin but remember a deliberate reopen', () =>
  withDeniedTree('float', false, async page => {
    const panel = page.locator('#treeglyph-root .treeglyph-side-bar-body-wrapper');
    const host = page.locator('#branch-picker-repos-header-ref-selector');
    const denied = panel.getByRole('heading', { name: 'Access Denied', includeHidden: true });
    const close = panel.getByRole('button', { name: 'Close settings' });
    await page.locator('.treeglyph-toggle-show-button').hover();
    await expect(denied).toBeVisible();
    await panel.getByRole('button', { name: 'Toggle sidebar dock mode between float and persistent' }).click();
    await expect(panel).toHaveClass(/toggle-mode-persistent/);
    await expect(denied).toBeVisible();
    await host.click();
    await page.keyboard.press('Alt+k');
    await expect(close).toBeFocused();
    await page.reload();
    await expect(denied).toBeAttached();
    await expect(panel).toHaveClass(/toggle-mode-persistent.*collapsed/); // Only settings had opened.
    await host.click();
    await page.keyboard.press('Alt+k');
    await expect(close).toBeFocused();
    await page.reload();
    await expect(denied).toBeVisible(); // Opening a genuinely collapsed manual panel is remembered.
  }));

test('adaptive placement follows a reserved PR file pane and leaves other review pages full width', async ({}, info) => {
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium', executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: ['--disable-sync', '--disable-background-networking', '--no-proxy-server',
      '--host-resolver-rules=MAP * ~NOTFOUND', '--disable-extensions-except=' + bundle, '--load-extension=' + bundle],
    viewport: { width: 1280, height: 800 },
  });
  const pr = 'https://github.com/acme/demo/pull/7';
  const title = 'Keep the sidebar usable when reviewing a change with a long descriptive pull request title';
  const prHeading = (pathname: string) => {
    // Modern Conversation has a compact sticky heading AND the real page title.
    if (pathname === '/acme/demo/pull/7') return `<div data-component="TitleArea"><h2 data-component="PH_Title">
      <div><a href="#top">${title}</a><span>#7</span></div>
      <div>reviewer merged 8 commits into <span>main</span> from <span>feature</span><button>Copy head branch name</button></div>
      </h2></div><div data-component="TitleArea"><div><h1 data-component="Heading">
      <span data-component="Text">${title}</span><span class="sr-only"> - #7</span></h1></div></div>`;
    if (pathname.endsWith('/files')) return `<h1 class="gh-header-title"><bdi class="js-issue-title markdown-title">${title}</bdi> <span>#7</span></h1>`;
    if (pathname.endsWith('/changes')) return '<div class="gh-header-title"><span>Unknown header layout</span><button>Copy head branch name</button></div>';
    if (pathname.includes('/issues/')) return '<h1 class="gh-header-title"><bdi class="markdown-title">An issue, not a PR</bdi></h1>';
    return '';
  };
  const fallback = '<aside id="side-metadata">Assignees and status</aside>';
  const list = `<diff-layout><button id="native-toggle" onclick="document.getElementById('files-column').hidden=!document.getElementById('files-column').hidden">Toggle native files</button>
    <div data-target="diff-layout.layoutContainer" style="display:flex;gap:12px">
      <aside data-target="diff-layout.sidebarContainer" id="files-column"><div>
        <input aria-label="Filter changed files"><file-tree data-target="diff-layout.fileTree"><a href="#diff-demo">Native changed file</a></file-tree>
      </div></aside>
      <section data-target="diff-layout.mainContainer" style="flex:1;min-width:0" id="diff-column"><div id="diff-demo"><div data-path="sample.py">Diff content</div></div><button>Review changes</button></section>
    </div></diff-layout>`;
  const header = (pathname: string) => `<!doctype html><meta name="octolytics-dimension-repository_nwo" content="acme/demo">
    <style>body{margin:0}img{max-width:100%}header{height:80px}#files-column{width:300px;height:70vh}file-tree{display:block}
    @media(max-width:850px){#files-column{position:absolute}}#side-metadata{position:absolute;right:5px}</style>
    <main><header><span itemprop="author"><a rel="author">acme</a></span><strong itemprop="name"><a href="/acme/demo">demo</a></strong>
    ${pathname.includes('/tree/') ? '<button id="branch-picker-repos-header-ref-selector">main</button>' : ''}
    <a href="/acme/demo/pull/7">Conversation</a> <a href="/acme/demo/pull/7/files">Files changed</a>
    <a href="/acme/demo/tree/main">Repository</a> <a href="/acme/demo/issues/7">Issue</a></header>`;
  try {
    await context.route(/^https?:\/\//, route => {
      const u = new URL(route.request().url());
      if (u.origin === 'https://github.com')
        return route.fulfill({ contentType: 'text/html', body: header(u.pathname) + prHeading(u.pathname) + (u.pathname.endsWith('/files') || u.pathname.endsWith('/changes') ? list : fallback) + '</main>' });
      if (u.origin !== 'https://api.github.com') return route.abort();
      const json = (body: unknown) => route.fulfill({ json: body, headers: { 'access-control-allow-origin': '*' } });
      // biome-ignore lint/style/useNamingConvention: the fixture mirrors GitHub's API.
      if (u.pathname === '/repos/acme/demo') return json({ default_branch: 'main' });
      if (u.pathname === '/repos/acme/demo/git/trees/main') return json({ sha: '0'.repeat(40), tree: [{ path: 'sample.py', mode: '100644', type: 'blob', sha: '1'.repeat(40) }], truncated: false });
      if (u.pathname === '/repos/acme/demo/pulls/7') return json({ head: { ref: 'branch' }, base: { ref: 'main' } });
      if (u.pathname === '/repos/acme/demo/pulls/7/files') return json([{ filename: 'sample.py', sha: '1'.repeat(40), additions: 1, deletions: 0, changes: 1, status: 'modified' }]);
      if (u.pathname === '/repos/acme/demo/pulls/7/comments') return json([]);
      return route.abort();
    });
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    const page = await context.newPage();
    // Seed a settled preference in this isolated profile; navigation must
    // never persist a temporary left docking decision over saved Right.
    const options = await context.newPage();
    await options.goto(new URL('/options.html', worker.url()).href);
    const seed = async (defer: boolean | null, mode: 'persistent' | 'float' = 'persistent', shortcut?: string) => options.evaluate(({ defer, mode, shortcut }) => {
      return (globalThis as typeof globalThis & { chrome: typeof import('webextension-polyfill') }).chrome.storage.local.set({
        'platform_github.com': { sidebarToggleMode: mode, intelligentToggle: null, deferToNativeFileTree: defer, ...(shortcut && { shortcut }),
          sidebarPlacement: 'right', useNativeCodeColumn: true },
      });
    }, { defer, mode, shortcut });
    await seed(null);
    const panel = page.locator('#treeglyph-root .treeglyph-side-bar-body-wrapper');
    const handle = page.locator('.treeglyph-toggle-show-button');
    const native = page.getByRole('link', { name: 'Native changed file' });
    const review = page.getByRole('button', { name: 'Review changes' });
    // Start from the host controls, just as a keyboard-only reviewer does.
    const activateRevealByKeyboard = async () => {
      for (let i = 0; i < 15 && !(await handle.evaluate(e => e === document.activeElement)); i++)
        await page.keyboard.press('Tab');
      await expect(handle).toBeFocused();
      await page.keyboard.press('Enter');
    };
    const openDrawerByKeyboard = async () => {
      await activateRevealByKeyboard();
      const close = panel.getByRole('button', { name: 'Collapse sidebar' });
      await expect(close).toBeFocused();
      await page.keyboard.press('Tab');
      await expect.poll(() => panel.evaluate(e => e.contains(document.activeElement))).toBe(true);
      await page.keyboard.press('Shift+Tab');
      await expect(close).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(handle).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(close).toBeFocused();
    };
    const diffWidth = () => page.locator('#diff-column').evaluate(el => el.getBoundingClientRect().width);
    await page.goto(pr + '/files');
    await expect(panel.locator('a.node-item').first()).toBeVisible();
    await expect(panel).toHaveClass(/placement-left/);
    await expect(native).toBeHidden();
    await expect(review).toBeVisible();
    await expect.poll(diffWidth).toBe(968);
    const badge = panel.locator('a.branch-name');
    await expect(badge).toHaveAccessibleName(title);
    await expect(badge).toHaveAttribute('href', pr);
    const file = panel.locator('a.node-item[title="sample.py"]');
    await expect(file).toHaveAttribute('href', /#diff-demo$/);
    await file.getByText('sample.py', { exact: true }).click();
    await expect(page).toHaveURL(/#diff-demo$/);
    await panel.getByRole('button', { name: 'Show GitHub file tree' }).click();
    await expect(native).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Filter changed files' })).toBeFocused();
    await expect.poll(diffWidth).toBe(968);
    const restoreTreeGlyph = page.getByRole('button', { name: 'Open TreeGlyph file tree' });
    const restoreBounds = await restoreTreeGlyph.boundingBox();
    const filterBounds = await page.getByRole('textbox', { name: 'Filter changed files' }).boundingBox();
    if (!restoreBounds || !filterBounds) throw new Error('Missing native review navigation');
    expect(restoreBounds.width).toBeGreaterThan(40);
    expect(restoreBounds.y + restoreBounds.height).toBeLessThanOrEqual(filterBounds.y);
    await page.keyboard.press('Shift+Tab');
    await expect(restoreTreeGlyph).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(panel.getByRole('button', { name: 'Show GitHub file tree' })).toBeFocused();
    await expect(native).toBeHidden();
    await page.getByRole('button', { name: 'Toggle native files' }).click();
    await expect(panel).toHaveClass(/collapsed/);
    await expect.poll(diffWidth).toBe(1280);
    await openDrawerByKeyboard();
    await expect(panel).toHaveClass(/placement-right/);
    await expect(file).toBeVisible();
    await expect.poll(diffWidth).toBe(1280); // opened explicitly but reserves no gutter
    await page.getByRole('button', { name: 'Toggle native files' }).click();
    await expect(panel).toHaveClass(/placement-left/);
    await expect(native).toBeHidden();
    await expect.poll(diffWidth).toBe(968);
    // A mobile slide-over is not a reserved review column.
    await page.setViewportSize({ width: 780, height: 800 });
    await expect(panel).toHaveClass(/collapsed/);
    await expect(native).toBeVisible();
    await expect.poll(diffWidth).toBe(780);
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(panel).toHaveClass(/placement-left/);
    await expect(native).toBeHidden();

    await page.getByRole('link', { name: 'Conversation' }).click();
    await expect(panel).toHaveClass(/collapsed/);
    await expect(page.getByText('Assignees and status')).toBeVisible();
    await openDrawerByKeyboard();
    await expect(panel.locator('a.node-item').first()).toBeVisible();
    await expect(panel).toHaveClass(/placement-right/);
    expect(await page.locator('body').evaluate(el => el.getBoundingClientRect().width)).toBe(1280);
    await page.screenshot({ path: info.outputPath('pr-conversation-badge.png') });
    // Measure the actual painted badge in the default 260px drawer. The full
    // title stays available to assistive technology and on pointer hover.
    const size = await badge.evaluate(el => ({
      height: el.getBoundingClientRect().height, width: el.clientWidth, contentWidth: el.scrollWidth,
    }));
    await info.attach('conversation-badge', { body: JSON.stringify({ ...size, text: await badge.textContent() }), contentType: 'application/json' });
    await expect(badge).toHaveAccessibleName(title);
    await expect(badge).toHaveAttribute('title', title);
    await expect(badge).toHaveAttribute('href', pr);
    await expect(badge).toBeInViewport({ ratio: 1 });
    await expect(panel.locator('.repo-name')).toBeInViewport({ ratio: 1 });
    expect(size.height).toBeLessThanOrEqual(28);
    expect(size.contentWidth).toBeGreaterThan(size.width);
    await panel.getByRole('button', { name: 'Collapse sidebar' }).click();
    await page.getByRole('link', { name: 'Repository', exact: true }).click();
    await expect(panel.locator('a.node-item').first()).toBeVisible();
    await expect(badge).toHaveAccessibleName('main');
    await expect(badge).toHaveAttribute('href', 'https://github.com/acme/demo/tree/main');
    await expect(panel).toHaveClass(/placement-right/);
    expect(await page.locator('body').evaluate(el => el.getBoundingClientRect().width)).toBeLessThan(1280);
    await page.getByRole('link', { name: 'Issue', exact: true }).click();
    await expect(panel).toHaveClass(/collapsed/);
    await handle.click();
    await expect(badge).toHaveAccessibleName('main'); // Issue pages still browse the repo's default branch.
    await expect(badge).toHaveAttribute('href', 'https://github.com/acme/demo/tree/main');
    await page.getByRole('link', { name: 'Files changed' }).click();
    await expect(panel).toHaveClass(/placement-left/);
    await expect(native).toBeHidden();
    await page.goto('about:blank');
    await seed(true);
    await page.goto(pr + '/changes');
    await expect(native).toBeVisible(); // preserve explicit native-navigation preference
    await expect(panel).toHaveClass(/collapsed/);
    await handle.click();
    await expect(native).toBeHidden();
    await expect.poll(diffWidth).toBe(968);
    await expect(badge).toHaveAccessibleName('#7'); // No trustworthy title: never use the default branch.
    await expect(badge).toHaveAttribute('href', pr);
    const saved = await options.evaluate(async () =>
      (await (globalThis as typeof globalThis & { chrome: typeof import('webextension-polyfill') }).chrome.storage.local.get('platform_github.com'))['platform_github.com']);
    expect(saved).toMatchObject({ sidebarPlacement: 'right', intelligentToggle: null, deferToNativeFileTree: true });

    // Both ways of closing a drawer can retain the current settings page.
    // Reopening must focus that page, not its mounted but inert file tree.
    for (const mode of ['persistent', 'float'] as const) {
      await page.goto('about:blank');
      await seed(null, mode, 'alt+j');
      await page.goto(pr);
      await expect(panel).toHaveClass(/collapsed/);
      await activateRevealByKeyboard();
      await expect(panel.getByRole('button', { name: 'Collapse sidebar' })).toBeFocused();
      await panel.getByRole('button', { name: 'Settings', exact: true }).click();
      const settings = panel.getByRole('region', { name: 'TreeGlyph settings' });
      const closeSettings = settings.getByRole('button', { name: 'Close settings' });
      await expect(closeSettings).toBeFocused();
      if (mode === 'persistent') await page.keyboard.press('Alt+j');
      else await page.mouse.move(8, 600);
      await expect(panel).toHaveClass(/collapsed/);
      if (mode === 'persistent') await expect(handle).toBeFocused();
      await activateRevealByKeyboard();
      await expect(settings).toBeVisible();
      await expect.soft(closeSettings, mode + ' reopens the current settings view').toBeFocused();
      await page.keyboard.press('Tab');
      expect.soft(await settings.evaluate(el => el.contains(document.activeElement)), mode + ' Tab enters settings').toBe(true);
      await expect(page.getByText('Assignees and status')).toBeVisible();
    }
  } finally { await context.close(); }
});
