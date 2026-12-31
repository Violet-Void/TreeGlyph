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

async function openRepo(initialToken = '') {
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium', executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: ['--disable-extensions-except=' + bundle, '--load-extension=' + bundle,
      '--disable-sync', '--disable-background-networking', '--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND'],
    viewport: { width: 1280, height: 800 },
  });
  try {
    let reply: Reply = 'ok';
    const treeRequests: string[] = [];
    await context.route(/^https?:\/\//, async (route) => {
      const u = new URL(route.request().url());
      if (u.href === repoUrl) return route.fulfill({ contentType: 'text/html', body: repo });
      if (u.origin !== 'https://api.github.com') return route.abort();
      const json = (status: number, data: unknown, headers: Record<string, string> = {}) =>
        route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', ...headers }, body: JSON.stringify(data) });
      if (u.pathname === '/repos/acme/demo')
        // biome-ignore lint/style/useNamingConvention: the GitHub API requires this key.
        return json(200, { default_branch: 'main' });
      if (u.pathname !== '/repos/acme/demo/git/trees/main') return route.abort();
      const header = (await route.request().allHeaders()).authorization;
      treeRequests.push(header ? 'authenticated' : 'anonymous'); // Never record a credential.
      if (reply === 'offline') return route.abort('failed');
      if (reply === 'private') return json(404, { message: 'Not Found' });
      if (reply === 'rate') return json(403, { message: 'API rate limit exceeded' }, { 'x-ratelimit-remaining': '0' });
      if (reply === 'forbidden') return json(403, { message: 'Resource not accessible by personal access token' });
      if (header && header !== 'token ' + accepted) return json(401, { message: 'Bad credentials' });
      return json(200, tree);
    });
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    const configKey = 'platform_github.com';
    // Setup only: disposable profile, auto-pinned sidebar and optional legacy bad
    // value. Every recovery and save/clear below is a real user operation.
    await worker.evaluate(async ({ key, token }) => {
      await (globalThis as Extension).chrome.storage.local.set({
        [key]: { sidebarToggleMode: 'persistent', intelligentToggle: null, deferToNativeFileTree: false, accessToken: token },
      });
    }, { key: configKey, token: initialToken });
    const isStored = (value: string) => worker.evaluate(async ({ key, value }) =>
      (await (globalThis as Extension).chrome.storage.local.get(key))[key]?.accessToken === value,
    { key: configKey, value });
    const page = await context.newPage();
    await page.goto(repoUrl);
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
    await panel.getByRole('button', { name: 'Replace token' }).click();
    const replacement = panel.getByLabel('Access token for github.com', { exact: true });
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
