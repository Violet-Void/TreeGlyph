import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import {
  mkdtemp,
  mkdir,
  readFile,
  readdir,
  rm,
  rmdir,
  symlink,
  unlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { once } from 'node:events';
import { setTimeout as pause } from 'node:timers/promises';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { configFor, launcher, serverName, tools } from './harness-config.mjs';
import registerPi from './pi.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');

test('native profiles match the existing 11-tool Codex selection and stdio launcher', async () => {
  const codex = await readFile(join(root, '.codex/config.toml'), 'utf8');
  const selected = codex.match(/enabled_tools\s*=\s*(\[[^\]]+\])/)[1];
  assert.deepEqual(
    [...selected.matchAll(/"([^"\n]+)"/g)].map(([, name]) => name),
    tools
  );
  assert.equal(new Set(tools).size, 11);
  const claude = configFor('claude')['treeglyph-inspector'];
  assert.ok(
    claude.prompt.includes(JSON.stringify(join(root, 'dist/chrome-edge')))
  );
  assert.deepEqual(
    claude.tools,
    tools.map((t) => `mcp__${serverName}__${t}`)
  );
  const agy = configFor('antigravity').mcpServers[serverName];
  assert.deepEqual(agy.enabledTools, tools);
  for (const entry of [claude.mcpServers[0][serverName], agy]) {
    assert.equal(entry.command, process.execPath);
    assert.deepEqual(entry.args, [join(here, 'stdio.mjs')]);
    assert.equal(entry.env, undefined);
  }
});

test('CLI profiles work through a symlinked worktree and imports stay silent', async (t) => {
  const scratch = await mkdtemp(join(tmpdir(), 'treeglyph-config-'));
  const alias = join(scratch, 'worktree alias');
  await symlink(root, alias, process.platform === 'win32' ? 'junction' : 'dir');
  t.after(async () => {
    await unlink(alias);
    await rmdir(scratch);
  });
  const script = join(alias, 'tools', 'devtools', 'harness-config.mjs');
  const run = (args) =>
    spawnSync(process.execPath, args, { cwd: scratch, encoding: 'utf8' });
  for (const harness of ['claude', 'antigravity']) {
    const result = run([script, harness]);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), configFor(harness));
  }
  // An importer may not have an argv[1], or it may use it for an unrelated
  // argument. Even when it matches the module, we aren't running this CLI.
  const source = `await import(${JSON.stringify(pathToFileURL(script).href)})`;
  for (const args of [
    [],
    ['missing'],
    [join(here, 'harness-config.mjs'), 'claude'],
  ]) {
    const result = run(['--input-type=module', '-e', source, ...args]);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, '');
  }
});

test('Pi exposes only selected tools on explicit extension registration', () => {
  const registrations = [];
  registerPi({ registerMcpServer: (...args) => registrations.push(args) });
  assert.equal(registrations.length, 1);
  const [[name, cfg]] = registrations;
  assert.match(name, /^treeglyph_[a-f0-9]{24}$/);
  // Pi gives configured servers (even disabled ones) precedence over extension
  // registrations. A fixed name would lose its launcher and tool filters here.
  const effective = new Map([
    ...registrations,
    [serverName, { enabled: false }],
  ]);
  assert.equal(effective.get(name), cfg);
  assert.deepEqual([cfg.command, cfg.args], ['node', [launcher]]);
  registerPi({ registerMcpServer: (...args) => registrations.push(args) });
  assert.notEqual(registrations[1][0], name);
  assert.equal(cfg.exposure, 'hidden');
  assert.deepEqual(
    cfg.toolExposure,
    Object.fromEntries(tools.map((t) => [t, 'deferred']))
  );
});

test('OpenCode starts disabled, not pooled, and does not auto-approve inspector tools', async () => {
  const { mcp, policies, permissions } = JSON.parse(
    await readFile(join(root, 'opencode.json'), 'utf8')
  );
  const cfg = mcp.servers[serverName];
  assert.deepEqual(Object.keys(mcp.servers), [serverName]);
  assert.equal(cfg.disabled, true);
  assert.equal(cfg.pool, false);
  assert.deepEqual(cfg.command, [
    'git',
    '-c',
    'alias.treeglyph-devtools=!node tools/devtools/stdio.mjs',
    'treeglyph-devtools',
  ]);
  assert.equal(permissions, undefined);
  assert.deepEqual(policies, [
    { action: 'tool.use', resource: `${serverName}_*:*`, effect: 'deny' },
    ...tools.map((t) => ({
      action: 'tool.use',
      resource: `${serverName}_${t}:*`,
      effect: 'allow',
    })),
  ]);
});

test('Antigravity gets only its temporary MCP workspace and preserves the child exit status', {
  skip: process.platform === 'win32',
}, async (t) => {
  const sandbox = await mkdtemp(join(tmpdir(), 'treeglyph agy test '));
  t.after(() => rm(sandbox, { recursive: true, force: true }));
  const bin = join(sandbox, 'bin');
  const temp = join(sandbox, 'temporary profiles');
  const seen = join(sandbox, 'seen.json');
  await mkdir(bin);
  await mkdir(temp);
  await writeFile(
    join(bin, 'agy'),
    `#!/usr/bin/env node\nconst fs=require('node:fs'),path=require('node:path');const args=process.argv.slice(2);fs.writeFileSync(process.env.SEEN,JSON.stringify({args,cwd:process.cwd(),cfg:JSON.parse(fs.readFileSync(path.join(args[2],'.agents/mcp_config.json'),'utf8'))}));process.exitCode=17;`,
    { mode: 0o700 }
  );
  const run = spawnSync(
    'bash',
    [join(here, 'antigravity.sh'), '--effort', 'medium'],
    {
      cwd: sandbox,
      env: Object.fromEntries([
        ['PATH', `${bin}:${dirname(process.execPath)}:/usr/bin:/bin`],
        ['HOME', sandbox],
        ['TMPDIR', 'temporary profiles'],
        ['SEEN', seen],
      ]),
      encoding: 'utf8',
    }
  );
  assert.equal(run.status, 17, run.stderr);
  const { args, cwd, cfg } = JSON.parse(await readFile(seen, 'utf8'));
  assert.equal(cwd, root);
  assert.deepEqual(args, [
    '--no-server',
    '--add-dir',
    args[2],
    '--effort',
    'medium',
  ]);
  assert.equal(dirname(args[2]), temp);
  assert.deepEqual(cfg, configFor('antigravity'));
  assert.deepEqual(await readdir(temp), []);
});

// A harmless stand-in for an interactive agy. It records that the profile was
// still available during shutdown; never launches an account, MCP or browser.
for (const [signal, stubborn, group = false] of [
  ['SIGTERM', false],
  ['SIGINT', false],
  ['SIGINT', false, true],
  ['SIGQUIT', false],
  ['SIGQUIT', false, true],
  ['SIGTERM', true],
]) {
  const target = group ? 'private group with redirected stdin' : 'wrapper PID';
  test(`${target} ${signal} reaps ${stubborn ? 'unresponsive' : 'cooperative'} agy before cleanup`, {
    skip: process.platform === 'win32',
    timeout: 18000,
  }, async (t) => {
    const scratch = await mkdtemp(join(tmpdir(), 'treeglyph-agy-signal-'));
    const bin = join(scratch, 'bin');
    const temporary = join(scratch, 'tmp');
    const ready = join(scratch, 'ready');
    const notified = join(scratch, 'notified');
    await mkdir(bin);
    await mkdir(temporary);
    const fake = `#!/usr/bin/env node
const fs=require('node:fs'),path=require('node:path');
const config=path.join(process.argv[4],'.agents/mcp_config.json');
function stop(sig) {
  fs.appendFileSync(${JSON.stringify(notified)},sig+' '+fs.existsSync(config)+'\\n');
  ${group ? "process.kill(process.ppid,'SIGCONT');" : ''}
  ${stubborn ? '' : `setTimeout(()=>process.exit(41),${group ? 350 : 40});`}
}
for (const sig of ['SIGTERM','SIGINT','SIGQUIT']) process.on(sig,()=>stop(sig));
// Bounded fallback even if this same test runs on the old, orphaning wrapper.
setTimeout(()=>process.exit(99),7000);
const ready=${JSON.stringify(ready)};
fs.writeFileSync(ready+'.tmp',JSON.stringify({pid:process.pid,config}));fs.renameSync(ready+'.tmp',ready);\n`;
    await writeFile(join(bin, 'agy'), fake, { mode: 0o700 });
    const preview = spawn('bash', [join(here, 'antigravity.sh')], {
      cwd: scratch,
      env: Object.fromEntries([
        ['PATH', `${bin}:${dirname(process.execPath)}:/usr/bin:/bin`],
        ['HOME', scratch],
        ['TMPDIR', temporary],
      ]),
      detached: group, // Only this test's wrapper and fake child belong to the group.
      stdio: 'ignore',
    });
    const exited = once(preview, 'exit');
    let child;
    t.after(async () => {
      if (preview.exitCode === null && preview.signalCode === null) {
        if (group) preview.kill('SIGCONT');
        preview.kill('SIGTERM');
      }
      // Let an old orphan exercise its own bounded timeout before removing its fixture.
      if (child)
        for (let n = 0; n < 75; n++) {
          try {
            process.kill(child.pid, 0);
          } catch (e) {
            if (e.code === 'ESRCH') break;
            throw e;
          }
          await pause(100);
        }
      await rm(scratch, { recursive: true, force: true });
    });
    for (let n = 0; n < 350; n++) {
      try {
        child = JSON.parse(await readFile(ready, 'utf8'));
        break;
      } catch (e) {
        if (e.code !== 'ENOENT') throw e;
      }
      await pause(20);
    }
    assert.ok(child, 'fake agy initialized');
    if (group) {
      // Model a terminal signal reaching a foreground job with redirected stdin.
      // Let the fake child record that delivery before resuming the wrapper,
      // so a duplicate forward cannot be hidden by POSIX signal coalescing.
      preview.kill('SIGSTOP');
      process.kill(-preview.pid, signal);
    } else {
      preview.kill(signal);
    }
    const [code] = await exited;
    const expected =
      !group && (signal === 'SIGINT' || signal === 'SIGQUIT')
        ? 'SIGTERM'
        : signal;
    assert.equal(
      await readFile(notified, 'utf8'),
      `${expected} true\n`,
      'agy received exactly one shutdown request while its config existed'
    );
    assert.equal(code, stubborn ? 137 : 41);
    assert.throws(() => process.kill(child.pid, 0), { code: 'ESRCH' });
    assert.deepEqual(await readdir(temporary), []);
  });
}
