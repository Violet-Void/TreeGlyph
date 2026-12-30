import { spawn } from 'node:child_process';
import { constants } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const bundle = path.join(root, 'dist', 'chrome-edge');
const help = `Usage: npm run dev:browser -- [--url https://github.com/owner/repo] [--headless] [--offline]

Build and watch TreeGlyph, then open a separate Chromium window with it loaded.
Without --url the window opens TreeGlyph's local options. The normal browser
profile is never used. Closing this preview or pressing Ctrl-C removes its
temporary profile (including any test sign-in). Use --offline for local pages
only. Set PLAYWRIGHT_CHROMIUM_EXECUTABLE to an existing absolute Chromium path.
`;

function parse(argv) {
  const opts = { headless: false, offline: false, url: undefined };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') return { help: true };
    if (a === '--headless') {
      opts.headless = true;
      continue;
    }
    if (a === '--offline') {
      opts.offline = true;
      continue;
    }
    const raw =
      a === '--url' ? argv[++i] : a.startsWith('--url=') ? a.slice(6) : a;
    if (!raw || opts.url)
      throw Error('Provide exactly one optional HTTP(S) URL.');
    let url;
    try {
      url = new URL(raw);
    } catch {
      throw Error(
        'Use --url with an absolute HTTP(S) URL, or omit it for local settings.'
      );
    }
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.username ||
      url.password
    )
      throw Error(
        'Only HTTP(S) URLs without embedded credentials are supported.'
      );
    opts.url = url.href;
  }
  if (opts.offline && opts.url)
    throw Error('--offline opens local TreeGlyph settings; omit --url.');
  return opts;
}
export async function findChromium(chromium) {
  const override = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
  if (override && !path.isAbsolute(override))
    throw Error('PLAYWRIGHT_CHROMIUM_EXECUTABLE must be an absolute path.');
  const candidates = override
    ? [override]
    : [
        chromium.executablePath(),
        ...(process.platform === 'linux'
          ? ['/usr/bin/chromium', '/usr/bin/chromium-browser']
          : []),
        ...(process.platform === 'darwin'
          ? ['/Applications/Chromium.app/Contents/MacOS/Chromium']
          : []),
      ];
  for (const candidate of candidates) {
    try {
      const file = await fs.realpath(candidate);
      if (!(await fs.stat(file)).isFile()) continue;
      await fs.access(file, constants.X_OK);
      return file;
    } catch {}
  }
  throw Error(
    'No usable Chromium executable. Set PLAYWRIGHT_CHROMIUM_EXECUTABLE to an installed Chromium binary. No browser was installed.'
  );
}
function environment(home) {
  // Preserve the desktop session transport and locale, not npm/Git credentials
  // or another Chrome profile. All per-user config/cache goes into our scratch.
  const allowed = (
    'PATH DISPLAY WAYLAND_DISPLAY XDG_RUNTIME_DIR XDG_SESSION_TYPE XDG_CURRENT_DESKTOP ' +
    'DBUS_SESSION_BUS_ADDRESS XAUTHORITY LANG LANGUAGE TZ XDG_DATA_DIRS FONTCONFIG_FILE ' +
    'FONTCONFIG_PATH LD_LIBRARY_PATH LIBGL_DRIVERS_PATH SystemRoot SYSTEMROOT WINDIR ' +
    'COMSPEC PATHEXT TEMP TMP TMPDIR'
  ).split(' ');
  const env = {};
  for (const k of [
    ...allowed,
    ...Object.keys(process.env).filter((key) => key.startsWith('LC_')),
  ]) {
    const value = process.env[k];
    if (value !== undefined) env[k] = value;
  }
  // These names are the operating system's environment keys.
  for (const [key, value] of [
    ['HOME', home],
    ['USERPROFILE', home],
    ['XDG_CONFIG_HOME', path.join(home, 'config')],
    ['XDG_CACHE_HOME', path.join(home, 'cache')],
    ['XDG_DATA_HOME', path.join(home, 'data')],
    ['APPDATA', path.join(home, 'appdata')],
    ['LOCALAPPDATA', path.join(home, 'localappdata')],
  ])
    env[key] = value;
  return env;
}

// A Windows signal kills the watcher before it can stop the active build.
export async function stopWatcher(watcher, exited, graceMs = 7000) {
  if (watcher.connected) watcher.disconnect();
  const fallback = setTimeout(() => {
    if (watcher.exitCode === null && watcher.signalCode === null)
      watcher.kill('SIGKILL');
  }, graceMs);
  fallback.unref();
  try {
    await exited;
  } finally {
    clearTimeout(fallback);
  }
}

// Local automation can inspect its own disposable preview without exposing
// any debugging port or attaching to an existing browser.
export async function runDevBrowser(argv = process.argv.slice(2), onPreview) {
  const opts = parse(argv);
  if (opts.help) {
    process.stdout.write(help);
    return;
  }
  if (
    process.platform === 'linux' &&
    !opts.headless &&
    !process.env.DISPLAY &&
    !process.env.WAYLAND_DISPLAY
  )
    throw Error(
      'No graphical session. Run this command in a desktop terminal, or pass --headless for a local smoke test.'
    );
  let chromium;
  try {
    ({ chromium } = await import('@playwright/test'));
  } catch {
    throw Error('Run npm run setup in the TreeGlyph folder first.');
  }
  const executablePath = await findChromium(chromium);
  const pkg = JSON.parse(
    await fs.readFile(path.join(root, 'package.json'), 'utf8')
  );
  let preview,
    opening,
    scratch,
    ready = false,
    stopping = false;
  let finish;
  const finished = new Promise((resolve) => {
    finish = resolve;
  });
  // Reuse the normal dev watcher; it sends a build result over this private
  // parent-child channel. Avoid guessing readiness from stdout or a stale dist.
  const watcher = spawn(
    process.execPath,
    [path.join(root, 'scripts/dev.mjs')],
    {
      cwd: root,
      stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
    }
  );
  const watcherExited = new Promise((resolve) => {
    const ended = (code, signal) => resolve({ code, signal });
    // With inherited stdio, explicit IPC disconnect can leave only 'exit'.
    // A failed spawn instead emits 'close' without an 'exit'.
    watcher.once('exit', ended);
    watcher.once('close', ended);
  });
  async function stop(code = 0) {
    if (stopping) return;
    stopping = true;
    process.exitCode = code;
    try {
      const watcherStopped = stopWatcher(watcher, watcherExited);
      // Stop an established preview immediately. If Chromium is still starting,
      // launchPreview observes stopping and closes its own newly created context.
      if (preview) await preview.close().catch(() => {});
      await opening?.catch(() => {});
      if (preview) await preview.close().catch(() => {});
      await watcherStopped;
    } finally {
      try {
        if (scratch)
          await fs.rm(scratch, {
            recursive: true,
            force: true,
            maxRetries: 3,
            retryDelay: 120,
          });
        console.log(
          scratch
            ? 'TreeGlyph preview stopped; watcher closed and temporary profile removed.'
            : 'TreeGlyph preview stopped; watcher closed.'
        );
      } catch {
        console.error(
          'TreeGlyph could not remove its temporary preview folder:',
          scratch
        );
        process.exitCode = 1;
      } finally {
        finish();
      }
    }
  }
  function failed(e) {
    if (stopping) return;
    // Do not echo a repository URL, query string or authentication material.
    const msg = String(e instanceof Error ? e.message : e).split('\n')[0];
    console.error('TreeGlyph preview: ' + msg);
    void stop(1);
  }
  async function launchPreview() {
    const m = JSON.parse(
      await fs.readFile(path.join(bundle, 'manifest.json'), 'utf8')
    );
    if (m.name !== 'TreeGlyph' || m.version !== pkg.version)
      throw Error('Build did not produce the expected TreeGlyph extension.');
    scratch = await fs.mkdtemp(path.join(os.tmpdir(), 'treeglyph-preview-'));
    const home = path.join(scratch, 'home');
    await fs.mkdir(home, { mode: 0o700 });
    if (stopping) return;
    const context = await chromium.launchPersistentContext(
      path.join(scratch, 'profile'),
      {
        executablePath,
        channel: 'chromium',
        headless: opts.headless,
        chromiumSandbox: true,
        handleSIGINT: false,
        handleSIGTERM: false,
        handleSIGHUP: false,
        timeout: 25000,
        viewport: opts.headless ? { width: 1280, height: 840 } : null,
        env: environment(home),
        args: [
          `--disable-extensions-except=${bundle}`,
          `--load-extension=${bundle}`,
          '--disable-sync',
          ...(process.platform === 'linux' &&
          !opts.headless &&
          process.env.WAYLAND_DISPLAY &&
          (!process.env.DISPLAY || process.env.XDG_SESSION_TYPE === 'wayland')
            ? ['--ozone-platform=wayland']
            : []),
          '--disable-background-networking',
          '--disable-background-mode',
          '--no-default-browser-check',
          '--no-first-run',
          ...(opts.offline
            ? ['--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND']
            : []),
        ],
      }
    );
    preview = context;
    if (stopping) {
      await context.close();
      return;
    }
    context.once('close', () => {
      void stop(0);
    });
    if (opts.offline)
      await context.route(/^https?:\/\//, (route) => route.abort());
    const extensionWorker = (w) =>
      w.url().startsWith('chrome-extension://') &&
      new URL(w.url()).pathname === '/background.js';
    const worker =
      context.serviceWorkers().find(extensionWorker) ||
      (await context.waitForEvent('serviceworker', {
        predicate: extensionWorker,
        timeout: 15000,
      }));
    const manifest = await worker.evaluate(() => chrome.runtime.getManifest());
    if (manifest.name !== m.name || manifest.version !== m.version)
      throw Error('Chromium did not load the expected local TreeGlyph build.');
    const page = context.pages()[0] || (await context.newPage());
    // Some desktop builds keep background extensions alive when the last
    // window is closed. End our watcher even in that case, not the user's browser.
    const watchPage = (p) =>
      p.once('close', () =>
        setImmediate(() => {
          if (!stopping && context.pages().length === 0) void stop(0);
        })
      );
    for (const p of context.pages()) watchPage(p);
    context.on('page', watchPage);

    if (opts.url) {
      try {
        await page.goto(opts.url, { waitUntil: 'commit', timeout: 15000 });
      } catch {
        console.warn(
          'The requested page did not open. You can navigate manually in the preview.'
        );
      }
    } else {
      await page.goto(new URL('/options.html', worker.url()).href);
      await page
        .getByText('TreeGlyph', { exact: true })
        .first()
        .waitFor({ state: 'visible', timeout: 12000 });
    }
    if (stopping) return;
    ready = true;
    console.log(
      'TreeGlyph preview ready: ' +
        (opts.url ? 'local extension loaded.' : 'local options page visible.') +
        ' Watching for edits.'
    );
    console.log(
      'After a rebuild, reload TreeGlyph at chrome://extensions and refresh the repository tab. Close this browser or press Ctrl-C to stop and discard its temporary profile.'
    );
    if (onPreview) {
      // The callback owns only this process's fresh context. Invoke separately
      // from startup so closing the preview cannot deadlock on its own callback.
      void Promise.resolve()
        .then(() =>
          onPreview({
            context,
            page,
            worker,
            close: () => {
              void stop(0);
            },
          })
        )
        .catch(failed);
    }
  }
  watcher.on('message', (msg) => {
    if (stopping || msg?.type !== 'treeglyph-build-complete') return;
    if (!opening) {
      opening = launchPreview();
      opening.catch(failed);
    } else if (ready)
      console.log(
        'TreeGlyph rebuilt. Reload it at chrome://extensions, then refresh your tab.'
      );
  });
  watcher.once('error', failed);
  watcherExited.then(({ code, signal }) => {
    if (!stopping) {
      if (code === 0 || signal === 'SIGINT' || signal === 'SIGTERM')
        void stop(0);
      else
        failed(Error('The dev watcher stopped before the preview was closed.'));
    }
  });
  const stopSignal = () => {
    void stop(0);
  };
  process.once('SIGINT', stopSignal);
  process.once('SIGTERM', stopSignal);
  process.once('SIGHUP', stopSignal);
  try {
    await finished;
  } finally {
    for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP'])
      process.removeListener(sig, stopSignal);
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
)
  runDevBrowser().catch((e) => {
    console.error('TreeGlyph preview: ' + (e instanceof Error ? e.message : e));
    process.exitCode = 1;
  });
