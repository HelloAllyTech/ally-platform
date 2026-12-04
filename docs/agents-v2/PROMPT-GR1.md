# Session prompt: GR1 (configurable guardrails)

> Open a new Claude Code session from the main checkout (`cd ~/Desktop/ally/ally-platform && claude`), Default mode, and paste: **Read ~/Desktop/ally/ally-platform/docs/agents-v2/PROMPT-GR1.md and do what it says.**

0. **Pull the latest master first**, in the main checkout: `cd ~/Desktop/ally/ally-platform && git checkout master && git pull origin master`. Say the commit you got. If the pull fails (local changes, conflicts), stop and tell me; don't force anything.
1. Set up your own worktree from that master, then work only there:
   `git fetch origin && git worktree add ../ally-platform-gr1 -b feat/agents-v2-gr1 origin/master && cd ../ally-platform-gr1`
   After the pull, don't change files in the main checkout or any other worktree.
2. Read `docs/agents-v2/CONTEXT.md`, then `~/Desktop/ally/ally-platform/docs/agents-v2/chunk-gr1.md`. Copy the brief and this file into the worktree's `docs/agents-v2/` in your first commit. Tag commits `[GR1]`.
3. Do GR1: every safety pack becomes a list of editable rules with no behaviour change; Ally admins edit packs (tested before release); owners add, tighten, and switch off or loosen non-floor rules. **The crisis floor can never be switched off by anyone.**
4. Own database and ports, off Docker. Two other sessions run beside you (CR4 in `../ally-platform-cr4`, MD1 in `../ally-platform-md1`); never touch their worktrees.
5. **MD1 builds a new pack on your rule format.** Write the format (fields, kinds, floor vs adjustable, examples) into `CHUNK-GR1-NOTES.md` as soon as Step 0 is approved, and commit it, so MD1 can follow it.
6. **Stop 1:** Step 0, every rule each pack has today (where it lives, how it's enforced) as one table, plus the plan. Stops 2–4 as in the brief.
7. When done: `CHUNK-GR1-NOTES.md`, `PR-GR1.md`, the Progress row; push, open the PR with `gh pr create`, watch CI with `gh pr checks --watch`, fix failures on the branch. **Never merge.**
