#!/usr/bin/env bash
# SessionStart hook, registered in .claude/settings.json. On a laptop it does nothing.
# In a cloud session it starts every app's dependency install in the background and returns at
# once, so the session opens without waiting; scripts/cloud/run.sh waits for the app it needs.
if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ]; then
  exit 0
fi

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
for app in ally-be ally-web ally-ai ally-ai-learn ally-mobile; do
  setsid nohup bash "$root/scripts/cloud/prepare.sh" "$app" >/dev/null 2>&1 </dev/null &
done

cat <<'MSG'
Cloud session: every app's dependencies are installing in the background. Run app commands through
`scripts/cloud/run.sh <app> <command...>`; it waits for that app's install, which can take several
minutes the first time, so give that Bash call a 10-minute timeout.
Install state: `cat ~/.cache/ally-cloud/*.status` (logs alongside).
MSG
exit 0
