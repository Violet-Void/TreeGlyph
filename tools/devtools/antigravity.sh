#!/usr/bin/env bash
# Keep the original entrypoint; the reaping supervisor owns the terminal's PID.
exec node "$(dirname -- "$0")/antigravity.mjs" "$@"
