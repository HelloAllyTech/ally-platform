#!/usr/bin/env bash
# Runs a command inside one app with that app's dependencies and CI toolchain ready:
#   scripts/cloud/run.sh ally-be npm test -- src/llm
#   scripts/cloud/run.sh ally-ai poetry run pytest tests/test_health.py
#   scripts/cloud/run.sh ally-mobile flutter analyze
# In a cloud session it first waits for (or runs) that app's install, which can take several
# minutes the first time. Outside one it just runs the command in the app's directory.
set -euo pipefail

app="${1:?usage: scripts/cloud/run.sh <app> <command...>}"
shift
if [ "$#" -eq 0 ]; then
  echo "run.sh: no command given" >&2
  exit 2
fi

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
if [ "${CLAUDE_CODE_REMOTE:-}" = "true" ]; then
  bash "$root/scripts/cloud/prepare.sh" "$app"
  # shellcheck source=scripts/cloud/toolchain.sh
  . "$root/scripts/cloud/toolchain.sh"
  ally_cloud_toolchain "$app" "$root"
fi
cd "$root/$app"
exec "$@"
