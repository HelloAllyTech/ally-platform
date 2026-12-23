#!/usr/bin/env bash
# Save one plan to the `plans` branch of the private repository, where the Product Hub reads it.
#
#   save-plan.sh <plan.md> [--dry-run]
#
# The file is a plan as the save-plan skill writes it (see SKILL.md beside this script): a header
# naming its title and author, a `## Summary` and a `## Plan`. This script checks it, names it
# `plans/<today>-<title>.md`, and pushes it. Nothing is written to the repository you are working in.
#
#   --dry-run            check everything and say where it would be saved, but push nothing
#   ALLY_PLANS_REMOTE    another place to push to (a test repository); default is ally-private
#
# Needs only git, and read and write access to HelloAllyTech/ally-private. Runs on macOS and Linux.
set -euo pipefail

REMOTE="${ALLY_PLANS_REMOTE:-https://github.com/HelloAllyTech/ally-private.git}"
BRANCH="plans"
DIR="plans"
# The same limits ally-be reads with (ally-be/src/product-hub/plans/plans.rules.ts).
MAX_BYTES=400000
TITLE_MAX=160
SUMMARY_MAX=3800

die() {
  echo "save-plan: $*" >&2
  exit 1
}

file=""
dry=0
for arg in "$@"; do
  case "$arg" in
    --dry-run) dry=1 ;;
    -h | --help)
      sed -n '2,14p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    -*) die "unknown option: $arg" ;;
    *)
      [ -z "$file" ] || die "give one plan file at a time."
      file="$arg"
      ;;
  esac
done
[ -n "$file" ] || die "give the plan file to save: save-plan.sh <plan.md> [--dry-run]"
[ -f "$file" ] || die "no such file: $file"

# A plan never goes into a checkout: it could be committed to the public repository by accident.
if git -C "$(dirname "$file")" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  die "write the plan in a temporary folder outside any repository (mktemp -d), then save it from there."
fi

bytes=$(wc -c <"$file" | tr -d ' ')
[ "$bytes" -le "$MAX_BYTES" ] || die "the plan is $bytes bytes; the Hub reads at most $MAX_BYTES. Shorten it."

# --- the header: `key: value` lines between two `---` lines at the top -----------------------
[ "$(head -n 1 "$file" | tr -d '\r' | sed 's/[[:space:]]*$//')" = "---" ] ||
  die "the plan must start with a header: ---, title:, author:, saved:, ---"

header_value() {
  awk -v key="$1" '
    { sub(/\r$/, "") }
    NR == 1 { next }
    /^---[[:space:]]*$/ { exit }
    {
      at = index($0, ":")
      if (at < 2) next
      k = tolower(substr($0, 1, at - 1)); gsub(/^[[:space:]]+|[[:space:]]+$/, "", k)
      if (k != key) next
      v = substr($0, at + 1); gsub(/^[[:space:]]+|[[:space:]]+$/, "", v)
      if (v ~ /^".*"$/ || v ~ /^\047.*\047$/) v = substr(v, 2, length(v) - 2)
      print v
      exit
    }' "$file"
}

# The text under a `## <name>` heading, up to the next `#` or `##` heading.
section() {
  awk -v name="$1" '
    { sub(/\r$/, "") }
    !body { if (NR > 1 && $0 ~ /^---[[:space:]]*$/) body = 1; next }
    {
      line = $0; gsub(/^[[:space:]]+|[[:space:]]+$/, "", line)
      if (line ~ /^##?[[:space:]]+/) {
        head = tolower(line); sub(/^##?[[:space:]]+/, "", head)
        inside = (head == name)
        next
      }
      if (inside) print
    }' "$file"
}

title=$(header_value title)
author=$(header_value author)
[ -n "$title" ] || die "the header has no title: line."
[ -n "$author" ] || die "the header has no author: line. It is the email you sign in to Ally admin with."
printf '%s' "$author" | grep -Eq '^[^[:space:]@<>]+@[^[:space:]@<>]+\.[^[:space:]@<>]+$' ||
  die "the author must be an email address: the one you sign in to Ally admin with."
[ "${#title}" -le "$TITLE_MAX" ] || die "the title is ${#title} characters; keep it to $TITLE_MAX."

summary=$(section summary)
[ -n "$(printf '%s' "$summary" | tr -d '[:space:]')" ] ||
  die "the plan has no '## Summary'. The summary is the only part the Product Hub reads."
summary_chars=$(printf '%s' "$summary" | wc -m | tr -d ' ')
[ "$summary_chars" -le "$SUMMARY_MAX" ] ||
  die "the summary is $summary_chars characters; the Hub keeps $SUMMARY_MAX. Cut it to one page."
# The whole plan: everything after the `## Plan` heading, whatever headings it has of its own.
plan_lines=$(awk '
  { sub(/\r$/, "") }
  found { if ($0 ~ /[^[:space:]]/) n++; next }
  tolower($0) ~ /^[[:space:]]*##?[[:space:]]+plan[[:space:]]*$/ { found = 1 }
  END { print n + 0 }' "$file")
[ "$plan_lines" -gt 0 ] ||
  die "the plan has no '## Plan'. Put the whole plan under that heading."

# A last check for a pasted key or token. It names the line, never the text.
secret_line=$(grep -nE -e '-----BEGIN [A-Z ]*PRIVATE KEY-----' \
  -e 'AKIA[0-9A-Z]{16}' \
  -e 'gh[pousr]_[A-Za-z0-9]{30,}' \
  -e 'github_pat_[A-Za-z0-9_]{30,}' \
  -e 'sk-[A-Za-z0-9_-]{20,}' \
  -e 'xox[baprs]-[A-Za-z0-9-]{10,}' "$file" | head -n 1 | cut -d: -f1 || true)
[ -z "$secret_line" ] ||
  die "line $secret_line looks like a key or token. Take it out, then save again."

# --- the file's name --------------------------------------------------------------------------
slug=$(printf '%s' "$title" | LC_ALL=C tr '[:upper:]' '[:lower:]' |
  LC_ALL=C sed -e 's/[^a-z0-9]\{1,\}/-/g' -e 's/^-//' -e 's/-$//' | cut -c1-60 | sed 's/-$//')
[ -n "$slug" ] || slug="plan"
today=$(date +%F)

# --- the plans branch -------------------------------------------------------------------------
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
repo="$work/repo"

if ! git clone --quiet --depth 1 --single-branch --branch "$BRANCH" "$REMOTE" "$repo" 2>"$work/clone.log"; then
  sed 's/^/  /' "$work/clone.log" >&2
  die "could not read the plans branch of the private repository. On a laptop, check that you can open HelloAllyTech/ally-private. In a cloud session, attach that repository with push access first (the add_repo tool), then run this again."
fi

# The same plan saved twice (a retry after a lost connection) is saved once.
for existing in "$repo/$DIR/$today-$slug".md "$repo/$DIR/$today-$slug"-*.md; do
  if [ -f "$existing" ] && cmp -s "$existing" "$file"; then
    echo "Already saved: ${existing#"$repo"/} (branch $BRANCH)"
    exit 0
  fi
done

path="$DIR/$today-$slug.md"
n=2
while [ -e "$repo/$path" ]; do
  path="$DIR/$today-$slug-$n.md"
  n=$((n + 1))
done

if [ "$dry" -eq 1 ]; then
  echo "Dry run, nothing pushed. Would save: $path (branch $BRANCH)"
  exit 0
fi

mkdir -p "$repo/$DIR"
cp "$file" "$repo/$path"
git -C "$repo" add "$path"

# Who committed: git's own setting where there is one, else the plan's author.
identity=()
if [ -z "$(git -C "$repo" config user.email || true)" ]; then
  identity=(-c "user.email=$author" -c "user.name=${author%%@*}")
fi
git -C "$repo" ${identity[@]+"${identity[@]}"} commit --quiet -m "Save plan: $today-$slug"

attempt=1
until git -C "$repo" push --quiet origin "HEAD:$BRANCH" 2>"$work/push.log"; do
  [ "$attempt" -lt 4 ] || {
    sed 's/^/  /' "$work/push.log" >&2
    die "could not push the plan after $attempt tries. Nothing was saved. Check that you can write to HelloAllyTech/ally-private, then run this again."
  }
  sleep $((attempt * 2))
  # Someone saved a plan in the meantime: put this one on top of theirs.
  git -C "$repo" ${identity[@]+"${identity[@]}"} pull --quiet --rebase origin "$BRANCH" >/dev/null 2>&1 || true
  attempt=$((attempt + 1))
done

echo "Saved: $path (branch $BRANCH)"
