#!/usr/bin/env bash
# Session-only additional workspace. Never write to the user's Antigravity config.
set -euo pipefail
root=$(cd -- "$(dirname -- "$0")/../.." && pwd -P)
tmp=$(cd -- "${TMPDIR:-/tmp}" && pwd -P)
profile=$(mktemp -d -- "$tmp/treeglyph-agy.XXXXXXXX")
cleanup() {
  [[ ! -L "$profile" && ! -L "$profile/.agents" ]] || return 0
  rm -f -- "$profile/.agents/mcp_config.json"
  rmdir -- "$profile/.agents" "$profile" 2>/dev/null || :
}
trap cleanup EXIT
mkdir -m 700 -- "$profile/.agents"
node "$root/tools/devtools/harness-config.mjs" antigravity > "$profile/.agents/mcp_config.json"
cd -- "$root"
agy --no-server --add-dir "$profile" "$@"
