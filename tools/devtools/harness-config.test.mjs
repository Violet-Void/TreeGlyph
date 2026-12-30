import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  mkdtemp,
  mkdir,
  readFile,
  readdir,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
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

test('Pi exposes only selected tools on explicit extension registration', () => {
  const registrations = [];
  registerPi({ registerMcpServer: (...args) => registrations.push(args) });
  assert.equal(registrations.length, 1);
  const [[name, cfg]] = registrations;
  assert.deepEqual(
    [name, cfg.command, cfg.args],
    [serverName, 'node', [launcher]]
  );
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
