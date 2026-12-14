# Session prompt: MESH1 (model router, call log and test bench)

> Open a new Claude Code session (`cd ~/Desktop/ally/ally-platform && claude`), Default mode, and paste: **Read ~/Desktop/ally/ally-platform/docs/agents-v2/PROMPT-MESH1.md and do what it says.**

0. **Don't touch the main checkout.** It is Shehbaz's test environment. No checkout, pull, build or file change there, and never use its Docker stack, its database (`ally_local`) or ports :8001, :8081, :3001. You may read `docs/agents-v2/` from it.
1. Set up your own worktree and work only there:
   `cd ~/Desktop/ally/ally-platform && git fetch origin && git worktree add ../ally-platform-mesh1 -b feat/agents-v2-mesh1 origin/master && cd ../ally-platform-mesh1`
   Say the commit you started from.
2. Read `docs/agents-v2/CONTEXT.md`, then `~/Desktop/ally/ally-platform/docs/agents-v2/MODEL-MESH-PLAN.md` and `chunk-mesh1.md`, and the files they name. Copy the plan, the brief and this file into the worktree's `docs/agents-v2/` in your first commit. Tag commits `[MESH1]`.
3. **Do Step 0 only (section 3 of the brief). It is read-only:** no product code changes. Write `MESH1-STEP0.md`, send it to me and stop.
4. **Building starts only after CM1 is merged to master and I approve Step 0.** Check that CM1 is in master first; if it isn't, stop and tell me. Never do anything that could delay CM1's 10 Jan deploy.
5. Keep the branch current: at the start of building and before the PR, `git fetch origin` and merge `origin/master` into your branch, in your worktree only. Merge, don't rebase. Re-run the tests after each merge. Stop and report if a conflict touches crisis or safety files, the AI task registry, a migration, or anything I approved.
6. Own database and ports, off Docker. Other sessions may run beside you in their own worktrees; never touch them. Model comparisons share the AI key: when I say a quiet eval run is on, pause them.
7. Follow the brief's stops; send each to me and wait. Take sensible defaults on small choices and list them; bring me only decisions that change what a builder sees, what it costs, or how safety works.
8. When done: `CHUNK-MESH1-NOTES.md`, `PR-MESH1.md`, the Progress row; push, open the PR with `gh pr create`, watch CI with `gh pr checks --watch`, fix failures on the branch. **Never merge.**
