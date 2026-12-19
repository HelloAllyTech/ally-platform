# Task for a Claude desktop session (with Chrome): tighten `master` protection on HelloAllyTech/ally-platform

Context: we are making the Ally design system un-bypassable. A CI guard and CODEOWNERS (PR #674) only
work if GitHub enforces them. You need repository **admin** access. Do this in the browser at
`https://github.com/HelloAllyTech/ally-platform/settings/branches` (or Settings → Rules → Rulesets if
the repo uses rulesets). Do not change anything not listed. Take a screenshot of each page before and
after, and report exactly what you changed.

## Current state (read via the API on 2026-12-19)
- Rule on `master` exists. Required status checks: `dead-code`, `dead-code-be`, `dead-code-web`. Not strict (branches need not be up to date).
- No required pull request or approvals. No code-owner review. Conversation resolution not required.
- "Do not allow bypassing" (enforce for admins): **off**. Force pushes and deletions: already blocked.

## Settings to apply to the `master` rule
1. **Require a pull request before merging**: on.
   - Required approvals: **1**.
   - **Require review from Code Owners**: on.
   - **Dismiss stale pull request approvals when new commits are pushed**: on.
2. **Require conversation resolution before merging**: on.
3. **Require status checks to pass before merging**: keep the three existing checks and ADD these (type each name in the search box; they appear only if they have run recently):
   - `Lint & format (ally-web)`
   - `Typecheck (ally-web)`
   - `Vitest (admin 1/3)`, `Vitest (admin 2/3)`, `Vitest (admin 3/3)`
   - `Vitest (helpline 1/2)`, `Vitest (helpline 2/2)`
   - `Vitest (ui-shared)`
   - `docs-guard`, `docs-paths`, `concepts`, `gitleaks`
   Leave "Require branches to be up to date" as it is (off).
4. **Do not allow bypassing the above settings** (enforce for administrators): on. This is the setting that stops anyone, admins included, merging around the guard.
5. Keep: force pushes blocked, deletions blocked.

## Before you save: two checks
- **Path-filtered checks.** A required check that never reports leaves a PR stuck as "Expected". In this repo some jobs are gated by a `changes` job and report "skipped", which counts as passing. After saving, open or find a docs-only PR and confirm it is mergeable. If a required check shows "Expected, waiting" forever on a PR that doesn't touch that area, remove that one check and tell me its name.
- **Automation that pushes to `master`.** Required PRs block direct pushes, bots included. Look in `.github/workflows` for any workflow that does `git push` to `master` (release, changelog or version-bump jobs). If one exists, tell me its name before saving so we can handle it; do not add a bypass list on your own.

## Report back
- Each setting as it was and as it is now.
- The exact names of any required check that could not be found.
- Whether the docs-only PR check passed.
