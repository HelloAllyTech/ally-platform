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

# The Roleplay Lab lives in a private repository (HelloAllyTech/ally-private, folder
# roleplay-lab/; ../ally-changelog is its old name, for older clones). When the session has it checked out beside this repo,
# link it into the voice worker so its tests, tools and skills work; without it everything else
# works and Lab rooms and routes say "Roleplay Lab not installed".
for dir in "${ALLY_LAB_DIR:-}" "$root/../ally-private" "$root/../ally-changelog"; do
  lab="$dir/roleplay-lab/scripts/link.sh"
  [ -n "$dir" ] && [ -x "$lab" ] || continue
  bash "$lab" "$root/ally-ai-learn" >/dev/null 2>&1 \
    && echo "Roleplay Lab: linked into ally-ai-learn from $dir. Before building or changing a roleplay, read $dir/roleplay-lab/AGENTS.md." \
    || echo "Roleplay Lab: linking failed; run $lab by hand to see why."
  break
done

cat <<'MSG'
Cloud session: every app's dependencies are installing in the background. Run app commands through
`scripts/cloud/run.sh <app> <command...>`; it waits for that app's install, which can take several
minutes the first time, so give that Bash call a 10-minute timeout.
Install state: `cat ~/.cache/ally-cloud/*.status` (logs alongside).
MSG
exit 0
