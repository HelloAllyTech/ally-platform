#!/usr/bin/env bash
# Copies a11y-probe.test.tsx into the admin app for ONE Vitest run, then removes it, so no
# app code changes. Needs ally-web/node_modules (a symlink to a checkout that has them works).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
web="$(cd "$here/../../../../ally-web" && pwd)"
dest="$web/apps/ally-admin-dashboard/src/__a11y_spike__"
mkdir -p "$dest"
cp "$here/a11y-probe.test.tsx" "$dest/"
trap 'rm -rf "$dest"' EXIT
cd "$web"
NX_NO_CLOUD=true NX_DAEMON=false npx vitest run --config vite.config.ts \
  --root apps/ally-admin-dashboard src/__a11y_spike__/a11y-probe.test.tsx 2>&1 \
  | grep -E "\[probe\]|✓|✗|×|Test Files|Tests|Error|FAIL" | sed 's/^ *//'
