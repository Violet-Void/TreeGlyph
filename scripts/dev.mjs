import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const once = process.argv.includes('--once');
const dirs = ['src', 'sidebar/src', 'scripts', 'sidebar/icons', 'licenses'];
const files = new Map([
  ['', new Set(['LICENSE', 'package.json', 'tsconfig.json'])],
  [
    'sidebar',
    new Set(['package.json', 'build.cjs', '.swcrc', 'tsconfig.json']),
  ],
]);
let child;
let queued = false;
let timer;
let closing = false;
const watchers = [];
function build() {
  if (closing) return;
  if (child) {
    queued = true;
    return;
  }
  queued = false;
  child = spawn(process.execPath, [path.join(root, 'scripts/build.mjs')], {
    cwd: root,
    stdio: 'inherit',
  });
  child.on('error', (error) => console.error(error.message));
  child.on('close', (code, signal) => {
    child = undefined;
    if (closing) return;
    if (code === 0 && process.connected)
      process.send?.({ type: 'treeglyph-build-complete' }, () => {});
    if (once) {
      process.exitCode = code ?? 1;
      return;
    }
    if (code !== 0)
      console.error(
        'TreeGlyph build failed; watching for the next edit.',
        signal || code
      );
    if (queued) build();
  });
}
function change(name) {
  // The bundler writes these generated indexes while building.
  if (name === 'src/icon-list.json' || name === 'src/pack-previews.json')
    return;
  clearTimeout(timer);
  timer = setTimeout(build, 120);
}
if (!once) {
  for (const name of dirs)
    watchers.push(
      fs.watch(path.join(root, name), { recursive: true }, (_, file) => {
        if (file) change(name + '/' + String(file).split(path.sep).join('/'));
      })
    );
  // Watch containing directories: editors often replace an entire file on save.
  for (const [dir, names] of files)
    watchers.push(
      fs.watch(path.join(root, dir), (_, file) => {
        if (file && names.has(String(file)))
          change(path.posix.join(dir, String(file)));
      })
    );
  const stop = () => {
    if (closing) return;
    closing = true;
    if (process.connected) process.disconnect();
    clearTimeout(timer);
    for (const w of watchers) w.close();
    const active = child;
    if (active) {
      active.kill('SIGTERM');
      const timer = setTimeout(() => {
        if (active.exitCode === null && active.signalCode === null)
          active.kill('SIGKILL');
      }, 4000);
      timer.unref();
      active.once('close', () => clearTimeout(timer));
    }
  };
  if (typeof process.send === 'function') process.once('disconnect', stop);
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  console.log(
    'TreeGlyph is watching local sources. Load dist/chrome-edge, then reload the extension after edits.'
  );
}
build();
