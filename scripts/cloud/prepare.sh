#!/usr/bin/env bash
# Installs one app's dependencies in a cloud session (claude.ai/code or the Claude phone app) the
# way that app's CI job does. Idempotent: skips when the dependency files are unchanged since the
# last good install. Concurrent runs queue on a lock, which is how run.sh waits for the background
# install session-start.sh began. Does nothing outside a cloud session.
set -uo pipefail

app="${1:?usage: scripts/cloud/prepare.sh <ally-be|ally-web|ally-ai|ally-ai-learn|ally-mobile>}"
if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ]; then
  echo "prepare.sh: not a cloud session; install $app's dependencies yourself." >&2
  exit 0
fi

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
state="${XDG_CACHE_HOME:-$HOME/.cache}/ally-cloud"
mkdir -p "$state"
# shellcheck source=scripts/cloud/toolchain.sh
. "$root/scripts/cloud/toolchain.sh"

case "$app" in
  ally-be|ally-web)
    inputs=(package.json package-lock.json); install=(npm ci --no-audit --no-fund)
    present() { [ -d node_modules ]; } ;;
  ally-ai|ally-ai-learn)
    inputs=(pyproject.toml poetry.lock); install=(poetry install --no-interaction --with dev)
    present() { poetry env info --path >/dev/null 2>&1; } ;;
  ally-mobile)
    inputs=(pubspec.yaml pubspec.lock); install=(flutter pub get)
    present() { [ -f .dart_tool/package_config.json ]; } ;;
  *)
    echo "prepare.sh: unknown app '$app'" >&2
    exit 2 ;;
esac

exec 9>"$state/$app.lock"
flock 9 # queue behind an install that is already running for this app

cd "$root/$app" || exit 1
stamp="$state/$app.sha256"
if present && sha256sum --check --status "$stamp" 2>/dev/null; then
  exit 0
fi

rm -f "$stamp"
echo running >"$state/$app.status"
{
  echo "== $(date -u +%FT%TZ) $app: ${install[*]}"
  ally_cloud_toolchain "$app" "$root" && "${install[@]}"
} >"$state/$app.log" 2>&1
rc=$?

if [ "$rc" -eq 0 ]; then
  sha256sum "$root/scripts/cloud/prepare.sh" "$root/scripts/cloud/toolchain.sh" "${inputs[@]}" >"$stamp"
  echo ok >"$state/$app.status"
else
  echo "failed (exit $rc)" >"$state/$app.status"
  echo "prepare.sh: $app install failed (exit $rc). Last lines of $state/$app.log:" >&2
  tail -n 30 "$state/$app.log" >&2
fi
exit "$rc"
