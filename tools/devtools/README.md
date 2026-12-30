# Inspect TreeGlyph with Chrome DevTools

Use this when an agent needs to inspect rendered elements, styles, console
messages or screenshots. For a window you operate yourself, use
`npm run dev:browser`; keep the offline Playwright suite for repeatable tests.
The inspector starts its own disposable Chromium. It does **not** attach to the
preview window or your signed-in browser, and needs no token or debugging port.

## Codex: opt in for one session

From your **trusted feature worktree**:

```sh
npm run setup && npm run build  # if this worktree has not been built
npm ci --prefix tools/devtools --ignore-scripts
codex -c 'mcp_servers.treeglyph_devtools.enabled=true'
```

The optional install uses a separate lockfile. Neither the regular setup nor
a normal Codex session installs or starts it. In this session, `/mcp` shows
`treeglyph_devtools`. The next normal session starts with it disabled again;
no `codex mcp add`, global configuration or browser sign-in is necessary.
Codex ignores project config in untrusted repositories.

1. Ask the agent to call `install_extension` with the **absolute path** to
   this worktree's `dist/chrome-edge`, then `list_extensions`. Check the
   returned name/version and use its ID, not another installation's ID.
2. Inspect a local fixture or an explicitly chosen public repository using
   a page snapshot, CSS styles, console messages or a screenshot. Do not enter
   credentials or navigate private tabs in the inspector.
3. After rebuilding, call `reload_extension` with that ID and reload the test
   page. Ending the session closes its stdio server and temporary browser.

The server uses the same installed Chromium selection as `dev:browser`.
Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to an absolute executable if needed.
Only the selected browser tools are advertised to Codex. The launcher requests
worktree-scoped file access and disables usage reporting, CrUX requests,
automatic update checks and external DevTools config discovery. This is a
local development tool, not an OS sandbox.

## Shell agents without a native MCP connection

A running Dot does not acquire a native MCP tool just by adding this config.
On Arch Linux it can use the same project's optional CLI explicitly. Run this
from the **worktree root** after the optional install and build above:

```sh
(
  set -eu
  cli="$PWD/tools/devtools/node_modules/.bin/chrome-devtools"
  export CHROME_DEVTOOLS_SESSION_ID="$(node -p "require('node:crypto').randomUUID()")"
  export CHROME_DEVTOOLS_MCP_NO_CONFIG_DISCOVERY=1 CHROME_DEVTOOLS_MCP_NO_UPDATE_CHECKS=1
  export CHROME_DEVTOOLS_MCP_NO_USAGE_STATISTICS=1
  trap '"$cli" stop >/dev/null' EXIT
  "$cli" start --headless --isolated --idleTimeout=5m --categoryExtensions=true \
    --workspace="$PWD/dist/chrome-edge" --no-usage-statistics --no-performance-crux \
    --executablePath="${PLAYWRIGHT_CHROMIUM_EXECUTABLE:-/usr/bin/chromium}"
  "$cli" install_extension "$PWD/dist/chrome-edge"
  "$cli" list_extensions
  # Put any inspection commands here, before the subshell stops the session.
)
```

The private session ID and explicit stop keep this run separate from other
developers' daemons. If the five-minute idle limit expires before your next
inspection, rerun the block: a bare CLI tool call can start a new daemon
without the original flags. This checks Chromium, not Safari or iOS. See the
[pinned DevTools tool reference](https://github.com/ChromeDevTools/chrome-devtools-mcp/blob/chrome-devtools-mcp-v1.17.0/docs/tool-reference.md#install_extension),
[CLI guide](https://github.com/ChromeDevTools/chrome-devtools-mcp/blob/chrome-devtools-mcp-v1.17.0/docs/cli.md)
and [Codex project MCP configuration](https://developers.openai.com/codex/mcp/).

## Other harnesses

Use the **same optional install and build** above, from the trusted feature
worktree. Each route starts the same `stdio.mjs`; none attaches to your normal
browser or installs the MCP package on startup. The 11 selected tools cover
extension loading/reloading, navigation, snapshots, screenshots, CSS, clicks
and console output. These are client tool filters, not an operating-system
sandbox; existing managed policies and workspace trust still apply.

| Harness | Opt in from the worktree root | Lifetime |
| --- | --- | --- |
| Claude Code | `claude --agents "$(node tools/devtools/harness-config.mjs claude)" --agent treeglyph-inspector` | Only this inspector session. The inline agent has an explicit MCP tool list; no global or project `.mcp.json` is written. |
| Pi | `pi -e "$PWD/tools/devtools/pi.mjs"` | Only this session. The extension registers the native MCP server; only the selected tools are discoverable via tool search/Code Mode. Normal Pi sessions do not load this extension. |
| OpenCode **v2** | Open this worktree, then use `/mcps` to connect `treeglyph_devtools`. Disconnect there when finished. | The worktree’s server is configured **disabled**. A runtime connect applies to this directory until disconnect/server restart; clients sharing the directory can see that connection. Normal project startup does not launch it. |
| Antigravity CLI | `bash tools/devtools/antigravity.sh` | Only this CLI session. The launcher adds a temporary workspace containing the 11-tool config, starts `agy` without a shared server, and removes that config on exit. Normal workspaces and user settings are unchanged. |

Use the same `install_extension` → `list_extensions` → inspect → rebuild →
`reload_extension` sequence as with Codex. In a normal Claude coding session,
omit `--agent treeglyph-inspector` but keep `--agents ...`; invoke
`@agent-treeglyph-inspector` only when you need the inspector. Verify the
worktree’s stdio command in the host if that server name already exists; do not
use a colliding registration that connects to another browser.

Pi uses a fresh `treeglyph_<session suffix>` server name each time the explicit
extension loads. Select the entry from `tools/devtools/pi.mjs` in `/mcp`, not a
fixed-name server that was already present. File-configured names take
precedence in Pi; the inspector does not change or disable those entries.

Pi needs its built-in MCP support and
tool search or Code Mode; a replacement MCP plugin may choose different tools.
OpenCode keeps its Code Mode default. Its project [tool-use policies](https://opencode.ai/docs/policies/#tools) block unselected inspector tools and leave the selected tools subject to the normal user/agent permission checks; the exceptions do **not** pre-approve any action. Its raw server catalog can include tools the agent may not use.

Antigravity App/IDE users can print the profile instead:

```sh
node tools/devtools/harness-config.mjs antigravity
```

Merge **only** the `mcpServers.treeglyph_devtools` entry into the trusted
worktree’s `.agents/mcp_config.json`; set its `disabled` field to `true` after use.
The temporary directory added by the CLI contains only that session’s generated
MCP registration. Follow the normal workspace trust prompt if one appears.
The terminal stays with Antigravity, including interactive Ctrl-C and POSIX Ctrl-\ to quit. Send `TERM`
to the launcher PID to end the local CLI; the launcher waits for its exit
before removing the registration and bounds the wait if the child is stuck.
The explicit App/IDE file-based alternative persists in that worktree, unlike the CLI
launcher. Don't paste into a global config or commit the machine-specific
absolute paths. Some standalone `mcp list` commands show only user/global
servers: use the running workspace session's `/mcp` (OpenCode: `/mcps`). If a
client lacks native MCP or workspace trust is unavailable, the isolated shell
CLI above still works without registering anything. No iOS/Safari inspection
is implied.

Run `npm --prefix tools/devtools test` to check the native profile filters, worktree paths and temporary-config cleanup; these checks don’t need an account. In an account-free Antigravity CLI, ACP initialization succeeds, but `session/new` requires authentication. The launcher and native configuration parser can be tested without signing in; an authenticated workspace tool call is not covered by those checks.

Host references: [Claude inline MCP agents](https://code.claude.com/docs/en/sub-agents#scope-mcp-servers-to-a-subagent), [Pi MCP exposure](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/mcp.md), [OpenCode v2 MCP](https://opencode.ai/docs/mcp-servers/) and [Antigravity workspace discovery](https://antigravity.google/docs/customization-discovery/).
