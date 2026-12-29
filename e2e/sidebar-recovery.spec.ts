import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { chromium, expect, test } from '@playwright/test';
import type Browser from 'webextension-polyfill';

type Extension = typeof globalThis & { chrome: typeof Browser };
test('a transient sidebar-preference read fails closed and recovers from the existing tab receiver', async () => {
  // The actual built entry points are unchanged. Add one fixture-only script
  // to the same isolated extension world so its first canonical preference
  // read fails on each navigation. No real profile or account is touched.
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'treeglyph-fault-'));
  const bundle = path.join(dir, 'build');
  try {
    await fs.cp(path.resolve(__dirname, '../dist/chrome-edge'), bundle, {
      recursive: true,
    });
    const manifestFile = path.join(bundle, 'manifest.json');
    const manifest = JSON.parse(await fs.readFile(manifestFile, 'utf8'));
    manifest.content_scripts.unshift({
      matches: ['https://github.com/*'],
      js: ['read-fault-fixture.js'],
      // biome-ignore lint/style/useNamingConvention: the manifest requires run_at.
      run_at: 'document_start',
    });
    await fs.writeFile(manifestFile, JSON.stringify(manifest));
    await fs.writeFile(
      path.join(bundle, 'read-fault-fixture.js'),
      `(() => {
      const area=chrome.storage.local;
      const read=area.get.bind(area);
      let count=0;
      area.get=(keys,...rest)=>{
        if(keys && Object.hasOwn(keys,'treeglyphGithubSidebar')){
          document.documentElement.dataset.fixtureReads=String(++count);
          if(count===1) throw Error('Synthetic preference read failure');
        }
        return read(keys,...rest);
      };
    })();`
    );
    const context = await chromium.launchPersistentContext(
      path.join(dir, 'profile'),
      {
        channel: 'chromium',
        executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
        args: [
          '--disable-extensions-except=' + bundle,
          '--load-extension=' + bundle,
          '--no-proxy-server',
          '--disable-sync',
          '--disable-background-networking',
          '--host-resolver-rules=MAP * ~NOTFOUND',
        ],
      }
    );
    try {
      await context.route(/^https?:\/\//, (r) =>
        new URL(r.request().url()).origin === 'https://github.com'
          ? r.fulfill({
              contentType: 'text/html',
              body: '<!doctype html><html><head><meta name="octolytics-dimension-repository_nwo" content="acme/demo"></head><body><div data-turbo-body>Offline fixture</div></body></html>',
            })
          : r.abort()
      );
      const worker =
        context.serviceWorkers()[0] ||
        (await context.waitForEvent('serviceworker'));
      const options = await context.newPage();
      await options.goto(new URL('/options.html', worker.url()).href);
      const page = await context.newPage();
      for (const enabled of [false, true]) {
        await options.evaluate(
          (v) =>
            (globalThis as Extension).chrome.storage.local.set({
              treeglyphGithubSidebar: v,
            }),
          enabled
        );
        await page.goto('https://github.com/acme/demo?case=' + enabled);
        const html = page.locator('html'),
          root = page.locator('#treeglyph-root');
        await expect(html).toHaveAttribute('data-fixture-reads', '1');
        await expect(root).toHaveCount(0);
        await expect(html).toHaveAttribute(
          'data-treeglyph-icons-status',
          'active'
        );
        await page.bringToFront();
        await options.evaluate(async () => {
          const api = (globalThis as Extension).chrome;
          const tab = (
            await api.tabs.query({ active: true, currentWindow: true })
          )[0];
          if (!tab?.id) throw Error('Missing fixture tab');
          if (
            (await api.tabs.sendMessage(tab.id, {
              cmd: 'contentScriptReady',
            })) !== true
          )
            throw Error('Fixture tab did not acknowledge the ready probe');
          await api.tabs.sendMessage(tab.id, { cmd: 'init' });
        });
        await expect(html).toHaveAttribute('data-fixture-reads', '2', {
          timeout: 5000,
        });
        await expect(root).toHaveCount(enabled ? 1 : 0);
      }
    } finally {
      await context.close();
    }
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
