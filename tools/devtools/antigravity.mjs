import { spawn } from 'node:child_process';
import {
  lstatSync,
  mkdirSync,
  mkdtempSync,
  rmdirSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { constants, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { configFor } from './harness-config.mjs';

// Own the temporary workspace until this particular agy process exits. Never
// signal a process group, the user's shared server, or a remembered PID.
const root = fileURLToPath(new URL('../../', import.meta.url));
let profile;
let child;
let cutoff;
const handlers = new Map();
const alive = () =>
  child?.pid && child.exitCode === null && child.signalCode === null;

function afterGrace(action) {
  const timer = setTimeout(() => {
    if (alive()) action();
  }, 2500);
  timer.unref();
  return timer;
}
function forceStop() {
  child.kill('SIGKILL');
}

function removeEmptyDir(path) {
  try {
    rmdirSync(path);
  } catch (e) {
    if (e.code !== 'ENOTEMPTY' && e.code !== 'ENOENT') throw e;
  }
}
function cleanup() {
  if (!profile || !lstatSync(profile, { throwIfNoEntry: false })?.isDirectory())
    return;
  const dir = join(profile, '.agents');
  const config = join(dir, 'mcp_config.json');
  if (lstatSync(dir, { throwIfNoEntry: false })?.isDirectory()) {
    if (lstatSync(config, { throwIfNoEntry: false })) unlinkSync(config);
    removeEmptyDir(dir);
  }
  removeEmptyDir(profile);
}

try {
  const signals = ['SIGHUP', 'SIGINT', 'SIGTERM'];
  if (process.platform !== 'win32') signals.push('SIGQUIT');
  for (const signal of signals) {
    const onSignal = () => {
      if (!alive()) return;
      // A real terminal already delivers Ctrl-C to agy in our foreground
      // group. Do not send it twice or turn its interactive cancel into a kill.
      if (signal === 'SIGINT' && process.stdin.isTTY) return;
      // A terminal Ctrl-\ reaches both processes; Node cannot distinguish it
      // from QUIT sent to just our PID. Don't send QUIT twice. If agy is still
      // running after the grace period, request a graceful stop before KILL.
      if (signal === 'SIGQUIT' && process.stdin.isTTY) {
        cutoff ??= afterGrace(() => {
          child.kill('SIGTERM');
          cutoff = afterGrace(forceStop);
        });
        return;
      }
      child.kill(signal);
      cutoff ??= afterGrace(forceStop);
    };
    handlers.set(signal, onSignal);
    process.on(signal, onSignal);
  }
  profile = mkdtempSync(join(resolve(tmpdir()), 'treeglyph-agy.'));
  const dir = join(profile, '.agents');
  mkdirSync(dir, { mode: 0o700 });
  writeFileSync(
    join(dir, 'mcp_config.json'),
    JSON.stringify(configFor('antigravity')),
    {
      mode: 0o600,
      flag: 'wx',
    }
  );
  child = spawn(
    'agy',
    ['--no-server', '--add-dir', profile, ...process.argv.slice(2)],
    { cwd: root, stdio: 'inherit' }
  );
  const [code, signal] = await new Promise((resolveExit, reject) => {
    let startError;
    child.on('error', (error) => {
      if (!child.pid) startError = error;
      else console.error('TreeGlyph Antigravity:', error.message);
    });
    child.once('close', (code, signal) => {
      if (startError) reject(startError);
      else resolveExit([code, signal]);
    });
  });
  process.exitCode = code ?? 128 + (constants.signals[signal] ?? 0);
} catch (error) {
  console.error('TreeGlyph Antigravity:', error.message);
  process.exitCode = error.code === 'ENOENT' ? 127 : 1;
} finally {
  clearTimeout(cutoff);
  // Remove only the generated registration, never other entries or linked directories.
  try {
    cleanup();
  } catch (error) {
    console.error('TreeGlyph Antigravity cleanup:', error.message);
    if (!process.exitCode) process.exitCode = 1;
  }
  for (const [signal, handler] of handlers) process.off(signal, handler);
}
