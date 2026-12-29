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
