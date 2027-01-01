import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { chromium, expect, test } from '@playwright/test';
import type Browser from 'webextension-polyfill';

const bundle = path.resolve(__dirname, '../dist/chrome-edge');
const repoUrl = 'https://github.com/acme/demo/tree/main';
const repo = '<!doctype html><html><head><meta name="octolytics-dimension-repository_nwo" content="acme/demo"></head><body><div data-turbo-body><main><span itemprop="author"><a rel="author">acme</a></span><strong itemprop="name"><a href="/acme/demo">demo</a></strong><button id="branch-picker-repos-header-ref-selector">main</button><a href="/acme/demo/blob/main/README.md">README.md</a></main></div></body></html>';
const tree = { sha: 'a'.repeat(40), truncated: false, tree: [
  { path: 'README.md', mode: '100644', type: 'blob', sha: 'b'.repeat(40), url: 'https://api.github.com/fixture/readme' },
] };
type Reply = 'ok' | 'offline' | 'private' | 'rate' | 'forbidden';
type Extension = typeof globalThis & { chrome: typeof Browser };
const accepted = 'test-fixture.v2:enterprise'; // No prefix/length/issuer-format assumption.
const rejected = 'test-fixture.expired';

async function openRepo(initialToken = '', { discoverBranch = false, extensionDir = bundle, treeData = tree } = {}) {
  const pageUrl = discoverBranch ? 'https://github.com/acme/demo/releases' : repoUrl;
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium', executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: ['--disable-extensions-except=' + extensionDir, '--load-extension=' + extensionDir,
      '--disable-sync', '--disable-background-networking', '--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND'],
    viewport: { width: 1280, height: 800 },
  });
  try {
    let reply: Reply = 'ok';
    const treeRequests: string[] = [];
    await context.route(/^https?:\/\//, async (route) => {
      const u = new URL(route.request().url());
      if (u.href === pageUrl) return route.fulfill({
        contentType: 'text/html', body: discoverBranch ? repo.replace(/<button[^>]*>main<\/button>/, '') : repo,
      });
      if (u.origin !== 'https://api.github.com') return route.abort();
      const json = (status: number, data: unknown, headers: Record<string, string> = {}) =>
        route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', ...headers }, body: JSON.stringify(data) });
      if (u.pathname === '/repos/acme/demo')
        // biome-ignore lint/style/useNamingConvention: the GitHub API requires this key.
        return json(200, { default_branch: 'main' });
      if (!u.pathname.startsWith('/repos/acme/demo/git/trees/')) return route.abort();
      const header = (await route.request().allHeaders()).authorization;
      treeRequests.push(header ? 'authenticated' : 'anonymous'); // Count all tree refs, never a credential.
      if (u.pathname !== '/repos/acme/demo/git/trees/main') return route.abort();
      if (reply === 'offline') return route.abort('failed');
      if (reply === 'private') return json(404, { message: 'Not Found' });
      if (reply === 'rate') return json(403, { message: 'API rate limit exceeded' }, { 'x-ratelimit-remaining': '0' });
      if (reply === 'forbidden') return json(403, { message: 'Resource not accessible by personal access token' });
      if (header && header !== 'token ' + accepted) return json(401, { message: 'Bad credentials' });
      return json(200, treeData);
    });
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    const configKey = 'platform_github.com';
    // Setup only: disposable profile, auto-pinned sidebar and optional legacy bad
    // value. Every recovery and save/clear below is a real user operation.
    await worker.evaluate(async ({ key, token, pinned }) => {
      await (globalThis as Extension).chrome.storage.local.set({
        [key]: { sidebarToggleMode: 'persistent', intelligentToggle: pinned ? true : null, deferToNativeFileTree: false, accessToken: token },
      });
    }, { key: configKey, token: initialToken, pinned: discoverBranch });
    const isStored = (value: string) => worker.evaluate(async ({ key, value }) =>
      (await (globalThis as Extension).chrome.storage.local.get(key))[key]?.accessToken === value,
    { key: configKey, value });
    const page = await context.newPage();
    await page.goto(pageUrl);
    const panel = page.locator('#treeglyph-root .treeglyph-side-bar-body-wrapper');
    return { context, page, panel, isStored, treeRequests, setReply: (v: Reply) => { reply = v; } };
  } catch (error) {
    await context.close();
    throw error;
  }
}

test('bad tokens cannot lock the real settings or survive an explicit replacement', async () => {
  const { context, page, panel, isStored, treeRequests } = await openRepo();
  try {
    const row = panel.locator('.node-item[title="README.md"]');
    await expect(row).toBeVisible();
    await panel.getByRole('button', { name: 'Settings', exact: true }).click();
    const settings = panel.getByRole('region', { name: 'TreeGlyph settings' });
    await settings.locator('summary').filter({ hasText: 'Access token' }).click();
    const input = settings.locator('input.access-token-input, .access-token-input input').first();
    await input.fill('not-a-token-🌳');
    await expect(settings.getByRole('alert')).toContainText('spaces or unsupported characters');
    await input.press('Enter');
    await expect(settings.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
    expect(await isStored('')).toBe(true);
    await input.fill(rejected);
    await settings.getByRole('button', { name: 'Save', exact: true }).click();
    await expect.poll(() => isStored(rejected)).toBe(true);
    await page.reload();
    await expect(panel.getByRole('heading', { name: 'Access token rejected' })).toBeVisible();
    expect(treeRequests.at(-1)).toBe('authenticated');
    const requestsAfterFailure = treeRequests.length;
    await panel.getByRole('button', { name: 'Manage access token' }).click();
    const restore = panel.getByRole('region', { name: 'Access Token', exact: true });
    await expect(restore.getByRole('heading', { name: 'Access Token', exact: true })).toBeVisible();
    await restore.getByRole('button', { name: 'Replace token' }).click();
    const controls = restore.locator('.access-token-input-control');
    await expect(controls).toHaveCSS('display', 'flex');
    await expect(controls).toHaveCSS('flex-wrap', 'wrap');
    await expect.poll(() => restore.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    const replacement = restore.getByLabel('Access token for github.com', { exact: true });
    await expect(replacement).toHaveAttribute('type', 'password');
    await expect(replacement).toHaveValue('');
    await replacement.fill(accepted);
    expect(await isStored(rejected)).toBe(true); // No silent credential deletion or fallback.
    expect(treeRequests).toHaveLength(requestsAfterFailure);
    await replacement.press('Enter');
    await expect(row).toBeVisible();
    await expect.poll(() => isStored(accepted)).toBe(true);
    await page.reload();
    await expect(row).toBeVisible();
    expect(treeRequests.slice(requestsAfterFailure)).not.toContain('anonymous');
  } finally { await context.close(); }
});

test('legacy malformed token can be cleared even after reloading the extension', async () => {
  const malformed = 'legacy-fixture-🌳';
  const { context, page, panel, isStored, treeRequests } = await openRepo(malformed);
  try {
    await expect(panel.getByRole('heading', { name: 'Access token rejected' })).toBeVisible();
    await page.reload();
    await expect(panel.getByRole('heading', { name: 'Access token rejected' })).toBeVisible();
    expect(treeRequests).toEqual([]); // Legacy invalid header never dispatched, including anonymously.
    expect(await isStored(malformed)).toBe(true);
    await panel.getByRole('button', { name: 'Manage access token' }).click();
    await panel.getByRole('button', { name: 'Clear', exact: true }).click();
    await panel.getByRole('button', { name: 'Confirm', exact: true }).click();
    await expect(panel.locator('.node-item[title="README.md"]')).toBeVisible();
    expect(treeRequests).toEqual(['anonymous']);
    await expect.poll(() => isStored('')).toBe(true);
  } finally { await context.close(); }
});

test('network, missing repository, permissions and rate limits retain their distinct recovery paths', async () => {
  const { context, page, panel, isStored, treeRequests, setReply } = await openRepo(accepted);
  try {
    const row = panel.locator('.node-item[title="README.md"]');
    await expect(row).toBeVisible();
    for (const [mode, reason] of [
      ['offline', 'Cannot connect to GitHub'],
      ['private', 'Repository or ref not found'],
      ['forbidden', 'Repository access denied'],
      ['rate', 'API rate limit reached'],
    ] as const) {
      setReply(mode);
      await page.reload();
      await expect(panel.getByText(reason, { exact: false }).first()).toBeVisible();
      await expect(row).toHaveCount(0);
      await panel.getByRole('button', { name: 'Manage access token' }).click();
      await expect(panel.getByRole('button', { name: 'Clear', exact: true })).toBeVisible();
      expect(await isStored(accepted)).toBe(true);
    }
    setReply('ok');
    await panel.getByRole('button', { name: 'Retry loading tree' }).click();
    await expect(row).toBeVisible();
    expect(treeRequests).not.toContain('anonymous');

    // Explicitly clearing a credential is not a way around a private 404.
    setReply('private');
    await page.reload();
    await panel.getByRole('button', { name: 'Manage access token' }).click();
    await panel.getByRole('button', { name: 'Clear', exact: true }).click();
    await panel.getByRole('button', { name: 'Confirm', exact: true }).click();
    await expect.poll(() => isStored('')).toBe(true);
    await expect.poll(() => treeRequests.at(-1)).toBe('anonymous');
    await expect(panel.getByText('Repository or ref not found', { exact: false })).toBeVisible();
    await expect(row).toHaveCount(0);
  } finally { await context.close(); }
});

for (const stage of ['metadata', 'tree'] as const) {
  for (const lateStatus of [401, 200]) {
    test(`replacing a token ignores an obsolete ${stage} HTTP ${lateStatus} after the new tree loads`, async () => {
      const { context, page, panel, isStored } = await openRepo('', { discoverBranch: stage === 'metadata' });
      const held = Promise.withResolvers<void>();
      const release = Promise.withResolvers<void>();
      try {
        const row = panel.locator('.node-item[title="README.md"]');
        await expect(row).toBeVisible();
        const apiUrl = stage === 'metadata'
          ? /^https:\/\/api\.github\.com\/repos\/acme\/demo$/
          : /^https:\/\/api\.github\.com\/repos\/acme\/demo\/git\/trees\/main\?/;
        // Hold only the synthetic first credential. Do not pause, fulfill or
        // otherwise steer the extension's replacement request.
        await context.route(apiUrl, async route => {
          if ((await route.request().allHeaders()).authorization !== 'token ' + rejected)
            return route.fallback();
          held.resolve();
          await release.promise;
          await route.fulfill({
            status: lateStatus, contentType: 'application/json',
            headers: { 'access-control-allow-origin': '*', 'x-treeglyph-fixture': 'superseded' },
            body: JSON.stringify(lateStatus === 401 ? { message: 'Bad credentials' }
              // biome-ignore lint/style/useNamingConvention: the GitHub API requires this key.
              : stage === 'metadata' ? { default_branch: 'superseded' }
              : { ...tree, tree: [{ ...tree.tree[0], path: 'superseded.md' }] }),
          });
        });
        const gear = panel.getByRole('button', { name: 'Settings', exact: true });
        const settings = panel.getByRole('region', { name: 'TreeGlyph settings' });
        await gear.click();
        await settings.locator('summary').filter({ hasText: 'Access token' }).click();
        await settings.getByLabel('Access token for github.com', { exact: true }).fill(rejected);
        await settings.getByRole('button', { name: 'Save', exact: true }).click();
        await held.promise;
        if (!await settings.isVisible()) await gear.click();
        const replace = settings.getByRole('button', { name: 'Replace token' });
        if (!await replace.isVisible()) await settings.locator('summary').filter({ hasText: 'Access token' }).click();
        await replace.click();
        const input = settings.getByLabel('Access token for github.com', { exact: true });
        await input.fill(accepted);
        await input.press('Enter');
        await expect.poll(() => isStored(accepted)).toBe(true);
        if (await settings.isVisible())
          await panel.getByRole('button', { name: 'Close settings' }).click();
        await expect(row).toBeVisible();
        const delivered = page.waitForResponse(r => r.headers()['x-treeglyph-fixture'] === 'superseded');
        release.resolve();
        expect(await (await delivered).finished()).toBeNull();
        // Seeing the row before the superseded promise settles is not proof.
        // Let content-script promise handlers and a React paint finish first.
        await page.evaluate(() => new Promise<void>(resolve =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
        await expect(row).toBeVisible();
        await expect(panel.getByRole('heading', { name: 'Access token rejected' })).toHaveCount(0);
        await expect(panel.locator('.node-item[title="superseded.md"]')).toHaveCount(0);
        expect(await isStored(accepted)).toBe(true);
      } finally {
        release.resolve();
        await context.close();
      }
    });
  }
}

test('a replaced token cannot seed a truncated tree with obsolete folder SHAs or fetch its submodule blob', async () => {
  const { context, page, panel, isStored } = await openRepo();
  const held = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const folderA = '1'.repeat(40);
  const folderB = '2'.repeat(40);
  const blobA = '3'.repeat(40);
  const childRequests: string[] = [];
  let retiredBlobRequests = 0;
  try {
    await expect(panel.locator('.node-item[title="README.md"]')).toBeVisible();
    await context.route(/^https:\/\/api\.github\.com\/repos\/acme\/demo\/git\/(trees|blobs)\//, async route => {
      const url = new URL(route.request().url());
      const key = url.pathname.split('/').pop();
      const json = (body: unknown, headers: Record<string, string> = {}) => route.fulfill({
        status: 200, contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*', ...headers }, body: JSON.stringify(body),
      });
      if (key === blobA) {
        retiredBlobRequests++;
        return json({ content: '', encoding: 'base64' });
      }
      if (key === folderA || key === folderB) {
        childRequests.push(key);
        return json({ ...tree, tree: [{ ...tree.tree[0], path: key === folderA ? 'old.md' : 'new.md' }] });
      }
      if (key !== 'main') return route.abort();
      const old = (await route.request().allHeaders()).authorization === 'token ' + rejected;
      if (old) { held.resolve(); await release.promise; }
      return json({ ...tree, truncated: true, tree: [
        { ...tree.tree[0], path: 'src', type: 'tree', sha: old ? folderA : folderB },
        ...(old ? [{ ...tree.tree[0], path: '.gitmodules', sha: blobA }] : []),
      ] }, old ? { 'x-treeglyph-fixture': 'old-generation' } : {});
    });
    const gear = panel.getByRole('button', { name: 'Settings', exact: true });
    const settings = panel.getByRole('region', { name: 'TreeGlyph settings' });
    await gear.click();
    await settings.locator('summary').filter({ hasText: 'Access token' }).click();
    await settings.getByLabel('Access token for github.com', { exact: true }).fill(rejected);
    await settings.getByRole('button', { name: 'Save', exact: true }).click();
    await held.promise;
    if (!await settings.isVisible()) await gear.click();
    const replace = settings.getByRole('button', { name: 'Replace token' });
    if (!await replace.isVisible()) await settings.locator('summary').filter({ hasText: 'Access token' }).click();
    await replace.click();
    const input = settings.getByLabel('Access token for github.com', { exact: true });
    await input.fill(accepted);
    await input.press('Enter');
    await expect.poll(() => isStored(accepted)).toBe(true);
    if (await settings.isVisible()) await panel.getByRole('button', { name: 'Close settings' }).click();
    const folder = panel.locator('.node-item[title="src"]');
    await expect(folder).toBeVisible();
    const stale = page.waitForResponse(r => r.headers()['x-treeglyph-fixture'] === 'old-generation');
    release.resolve();
    expect(await (await stale).finished()).toBeNull();
    // The superseded response has arrived. Let its body and UI callbacks settle
    // before exercising the current tree with a real folder click.
    await page.evaluate(() => new Promise<void>(resolve =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    await folder.click();
    await expect.poll(() => childRequests.length).toBeGreaterThan(0);
    expect(childRequests).toEqual([folderB]);
    expect(retiredBlobRequests).toBe(0);
    await expect(panel.locator('.node-item[title="src/new.md"]')).toBeVisible();
  } finally { release.resolve(); await context.close(); }
});

test('opening an empty folder in a complete repository tree leaves the sidebar usable', async () => {
  const { context, panel, treeRequests } = await openRepo('', { treeData: { ...tree, tree: [
    ...tree.tree, { ...tree.tree[0], type: 'tree', path: 'empty', sha: 'd'.repeat(40) },
  ] } });
  try {
    const folder = panel.locator('.node-item[title="empty"]');
    await expect(folder).toBeVisible();
    const loaded = treeRequests.length;
    expect(loaded).toBeGreaterThan(0); // The same counter observed the initial tree request.
    await folder.click();
    await expect(folder).toHaveAttribute('aria-expanded', 'true');
    await folder.click();
    await expect(folder).toHaveAttribute('aria-expanded', 'false');
    await expect(panel.locator('.node-item[title="README.md"]')).toBeVisible();
    await panel.getByRole('button', { name: 'Settings', exact: true }).click();
    await expect(panel.getByRole('region', { name: 'TreeGlyph settings' })).toBeVisible();
    expect(treeRequests).toHaveLength(loaded);
  } finally { await context.close(); }
});

test('a later 401 while expanding a deferred folder allows retry with the saved token', async () => {
  const { context, page, panel, isStored } = await openRepo(accepted);
  const sha = '4'.repeat(40);
  let deny = true;
  let children = 0;
  try {
    await expect(panel.locator('.node-item[title="README.md"]')).toBeVisible();
    await context.route(/^https:\/\/api\.github\.com\/repos\/acme\/demo\/git\/trees\//, async route => {
      const key = new URL(route.request().url()).pathname.split('/').pop();
      if (key !== 'main' && key !== sha) return route.abort();
      if (key === sha) children++;
      const denied = key === sha && (deny || (await route.request().allHeaders()).authorization !== 'token ' + accepted);
      return route.fulfill({ status: denied ? 401 : 200, contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(denied ? {} : {
          ...tree, truncated: key === 'main', tree: key === 'main'
            ? [{ ...tree.tree[0], path: 'src', type: 'tree', sha }]
            : [{ ...tree.tree[0], path: 'fresh.md' }],
        }),
      });
    });
    await page.reload();
    const folder = panel.locator('.node-item[title="src"]');
    await folder.click();
    await expect(panel.getByRole('heading', { name: 'Access token rejected' })).toBeVisible();
    await panel.getByRole('button', { name: 'Manage access token' }).click();
    await expect(panel.getByRole('button', { name: 'Clear', exact: true })).toBeVisible();
    expect(await isStored(accepted)).toBe(true);
    deny = false;
    await panel.getByRole('button', { name: 'Retry loading tree' }).click();
    await folder.click();
    await expect(panel.locator('.node-item[title="src/fresh.md"]')).toBeVisible();
    expect(children).toBe(2);
  } finally { await context.close(); }
});

test('interrupted response bodies and malformed JSON leave distinct recovery controls after a real save', async () => {
  // Routing only supplies complete bodies or aborts before headers. Add a
  // fixture-only fetch wrapper to the sidebar's isolated world so a native
  // Response can deliver headers and a chunk before failing its body read.
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'treeglyph-token-body-'));
  try {
    await fs.cp(bundle, dir, { recursive: true });
    const file = 'body-fault-fixture.js';
    await fs.writeFile(path.join(dir, file), `(() => {
      const original = globalThis.fetch.bind(globalThis);
      globalThis.fetch = (url, init) => {
        const data = document.documentElement.dataset;
        const mode = data.testBodyFault;
        if (!mode || !String(url).startsWith('https://api.github.com/repos/acme/demo/git/trees/'))
          return original(url, init);
        let first = true;
        return Promise.resolve(new Response(new ReadableStream({
          pull(c) {
            if (first) {
              first = false;
              c.enqueue(new TextEncoder().encode('{"tree":'));
            } else {
              data.testBodyConsumed = mode;
              if (mode.startsWith('interrupted')) c.error(new TypeError('Fixture connection interrupted'));
              else c.close();
            }
          }
        }), {status: mode.endsWith('403') ? 403 : 200, headers: {'content-type': 'application/json'}}));
      };
    })();`);
    const mf = path.join(dir, 'manifest.json');
    const manifest = JSON.parse(await fs.readFile(mf, 'utf8'));
    const sidebar = manifest.content_scripts.find((s: { js?: string[] }) => s.js?.includes('sidebar/content.js'));
    sidebar.js.splice(sidebar.js.indexOf('sidebar/content.js'), 0, file);
    await fs.writeFile(mf, JSON.stringify(manifest));
    const { context, panel, page, isStored, treeRequests } = await openRepo('', { extensionDir: dir });
    try {
      const row = panel.locator('.node-item[title="README.md"]');
      await expect(row).toBeVisible();
      for (const [mode, heading] of [
        ['interrupted', 'Cannot connect to GitHub.'],
        ['malformed', 'GitHub returned an unreadable response.'],
        ['interrupted403', 'Cannot connect to GitHub.'],
        ['malformed403', 'GitHub returned an unreadable response.'],
      ] as const) {
        // Arm only the test double; the owner still edits/retries in the real UI.
        await page.evaluate(mode => { document.documentElement.dataset.testBodyFault = mode; }, mode);
        if (mode === 'interrupted') {
          await panel.getByRole('button', { name: 'Settings', exact: true }).click();
          const settings = panel.getByRole('region', { name: 'TreeGlyph settings' });
          await settings.locator('summary').filter({ hasText: 'Access token' }).click();
          await settings.getByLabel('Access token for github.com', { exact: true }).fill(accepted);
          await settings.getByRole('button', { name: 'Save', exact: true }).click();
          if (await settings.isVisible())
            await panel.getByRole('button', { name: 'Close settings' }).click();
        } else {
          await panel.getByRole('button', { name: 'Retry loading tree' }).click();
        }
        await expect(page.locator('html')).toHaveAttribute('data-test-body-consumed', mode);
        await expect(panel.getByRole('heading', { name: heading })).toBeVisible();
        await panel.getByRole('button', { name: 'Manage access token' }).click();
        await expect(panel.getByRole('button', { name: 'Clear', exact: true })).toBeVisible();
        expect(await isStored(accepted)).toBe(true);
      }
      // End the fixture's outage before the user retries. It covers every
      // request for this key, including any superseded in-flight loads.
      await page.evaluate(() => { delete document.documentElement.dataset.testBodyFault; });
      await panel.getByRole('button', { name: 'Retry loading tree' }).click();
      await expect(row).toBeVisible();
      expect(treeRequests.at(-1)).toBe('authenticated');
    } finally { await context.close(); }
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});
