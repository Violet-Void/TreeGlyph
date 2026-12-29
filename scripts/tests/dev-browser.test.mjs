import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { stopWatcher } from '../dev-browser.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const cli = path.join(root, 'scripts/dev-browser.mjs');
test('validates options before starting a watcher or browser', () => {
  let result = spawnSync(process.execPath, [cli, '--help'], {
    cwd: root,
    encoding: 'utf8',
  });
  assert.equal(result.status, 0);
  assert.match(result.stdout, /temporary profile/);
  for (const args of [
    ['--url', 'file:///tmp/no'],
    ['--url', 'https://fixture:placeholder@example.invalid/'],
    ['--offline', '--url', 'https://example.invalid/'],
  ]) {
    result = spawnSync(process.execPath, [cli, ...args], {
      cwd: root,
      encoding: 'utf8',
    });
    assert.equal(result.status, 1);
    assert.doesNotMatch(result.stdout, /TreeGlyph is watching/);
    assert.doesNotMatch(result.stderr, /placeholder/);
  }
  result = spawnSync(process.execPath, [cli, '--headless'], {
    cwd: root,
    encoding: 'utf8',
    env: Object.assign(
      {},
      process.env,
      Object.fromEntries([
        ['PLAYWRIGHT_CHROMIUM_EXECUTABLE', 'relative/invalid'],
      ])
    ),
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /absolute path/);
});
test('disconnect lets the watcher clean up; force termination is only a fallback', async () => {
  for (const stuck of [false, true]) {
    const child = spawn(
      process.execPath,
      [
        '-e',
        `const active = setInterval(() => {}, 60000);
         process.once('disconnect', () => {
           if (!${stuck}) clearInterval(active);
         });
         process.send('ready');`,
      ],
      { stdio: ['ignore', 'ignore', 'ignore', 'ipc'] }
    );
    const exited = once(child, 'exit');
    try {
      await once(child, 'message');
      await stopWatcher(child, exited, stuck ? 80 : 3000);
      assert.equal(child.killed, stuck);
      if (!stuck) assert.deepEqual(await exited, [0, null]);
    } finally {
      if (child.exitCode === null && child.signalCode === null)
        child.kill('SIGKILL');
      await exited;
    }
  }
});
test('loads the real unpacked extension, displays local settings, and cleans up on Ctrl-C', {
  timeout: 100000,
}, async () => {
  const tmp = await fs.mkdtemp(
    path.join(os.tmpdir(), 'treeglyph-preview-test-')
  );
  const args = [cli, '--offline'];
  // CI normally has no desktop. Opt in only on a private display (e.g. Xvfb)
  // to run the same real-browser test in headed mode.
  if (process.env.TREEGLYPH_TEST_HEADED !== '1') args.push('--headless');
  const child = spawn(process.execPath, args, {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: Object.assign(
      {},
      process.env,
      Object.fromEntries(['TMPDIR', 'TEMP', 'TMP'].map((key) => [key, tmp]))
    ),
  });
  let log = '';
  const closed = new Promise((resolve, reject) => {
    child.once('close', (code, signal) => resolve({ code, signal }));
    child.once('error', reject);
  });
  let timer;
  try {
    await new Promise((resolve, reject) => {
      timer = setTimeout(
        () => reject(Error('Preview not ready: ' + log.slice(-1500))),
        75000
      );
      for (const stream of [child.stdout, child.stderr])
        stream.on('data', (data) => {
          log = (log + data.toString()).slice(-8192);
          if (
            log.includes('TreeGlyph preview ready: local options page visible.')
          )
            resolve();
        });
      closed.then(
        () => reject(Error('Preview exited before ready: ' + log.slice(-1500))),
        reject
      );
    });
    clearTimeout(timer);
    const scratch = (await fs.readdir(tmp)).filter((name) =>
      name.startsWith('treeglyph-preview-')
    );
    assert.equal(scratch.length, 1);
    assert(
      (await fs.stat(path.join(tmp, scratch[0], 'profile'))).isDirectory()
    );
    child.kill('SIGINT');
    assert.deepEqual(await closed, { code: 0, signal: null });
    assert.match(log, /watcher closed and temporary profile removed/);
    assert.equal(
      (await fs.readdir(tmp)).filter((name) =>
        name.startsWith('treeglyph-preview-')
      ).length,
      0
    );
  } finally {
    clearTimeout(timer);
    if (child.exitCode === null && child.signalCode === null)
      child.kill('SIGTERM');
    await closed.catch(() => {});
    await fs.rm(tmp, {
      recursive: true,
      force: true,
      maxRetries: 3,
      retryDelay: 120,
    });
  }
});
