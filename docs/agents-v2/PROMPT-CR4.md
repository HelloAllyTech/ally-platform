# Session prompt: CR4 (credits only)

> Open a new Claude Code session from the main checkout (`cd ~/Desktop/ally/ally-platform && claude`), Default mode, and paste: **Read ~/Desktop/ally/ally-platform/docs/agents-v2/PROMPT-CR4.md and do what it says.**

0. **Pull the latest master first**, in the main checkout: `cd ~/Desktop/ally/ally-platform && git checkout master && git pull origin master`. Say the commit you got. If the pull fails (local changes, conflicts), stop and tell me; don't force anything.
1. Set up your own worktree from that master, then work only there:
   `git fetch origin && git worktree add ../ally-platform-cr4 -b feat/agents-v2-cr4 origin/master && cd ../ally-platform-cr4`
   After the pull, don't change files in the main checkout or any other worktree.
2. Read `docs/agents-v2/CONTEXT.md`, then `~/Desktop/ally/ally-platform/docs/agents-v2/chunk-cr4.md`. Copy the brief and this file into the worktree's `docs/agents-v2/` in your first commit. Tag commits `[CR4]`.
3. Do CR4: credits are the only limit (no seats, plans, publish limit or packages); each assistant's budget split equally among its invited people, re-split on add or remove; public and WhatsApp visitors from the pool with an optional per-visitor cap; everyone sees their own limit.
4. Own database and ports, off Docker. Two other sessions run beside you (GR1 in `../ally-platform-gr1`, MD1 in `../ally-platform-md1`); never touch their worktrees.
5. **Stop 1:** the plan and a migration dry run before writing the migration. Stops 2–3 as in the brief.
6. When done: `CHUNK-CR4-NOTES.md`, `PR-CR4.md`, the Progress row; push, open the PR with `gh pr create`, watch CI with `gh pr checks --watch`, fix failures on the branch. **Never merge.**
