# Session prompt: MESH2 (wallet, budgets, the builder's own key and AI settings)

> Open a new Claude Code session (`cd ~/Desktop/ally/ally-platform && claude`) and paste: **Read ~/Desktop/ally/ally-platform/docs/agents-v2/PROMPT-MESH2.md and do what it says.**

0. **Don't touch the main checkout.** It is Shehbaz's test environment. No checkout, pull, build or file change there, and never use its Docker stack, its database (`ally_local`) or ports :8001, :8081, :3001. You may read `docs/agents-v2/` from it.
1. Set up your own worktree and work only there:
   `cd ~/Desktop/ally/ally-platform && git fetch origin && git worktree add ../ally-platform-mesh2 -b feat/agents-v2-mesh2 origin/master && cd ../ally-platform-mesh2`
   Say the commit you started from, and confirm MESH1 (`[MESH1]` commits) is in it.
2. Read `docs/agents-v2/CONTEXT.md`, then from `~/Desktop/ally/ally-platform/docs/agents-v2/`: `MODEL-MESH-PLAN.md`, `chunk-mesh2.md` (section 0 first), and the files they name, including `CHUNK-MESH1-NOTES.md`, `chunk-mesh1-admin.md` and `MESH1-KEY-DAY.md` from master. Copy the plan, the brief and this file into the worktree's `docs/agents-v2/` in your first commit. Tag commits `[MESH2]`.
3. **Do Step 0 (the brief's section 3), read-only:** write `MESH2-STEP0.md`, with the plan, the migration dry run and the screens, send me a short summary and stop.
4. **Defaults I've taken; confirm or question them in Step 0:**
   - A builder's own key that fails mid-conversation (revoked, empty, refused): the bot gives its out-of-credits message, crisis checks and crisis replies run on Ally's key, and the builder gets an alert at once.
   - OpenRouter's 5.5% fee on Ally credits is passed on at cost, no margin, for now.
5. **Nothing waits on the OpenRouter key.** Ally's key isn't set yet. Build and test everything with the router off (direct path) and on (with a fake key in tests). Never put a real key in any `.env` or test.
6. **Running beside you:** the ARCH1 session (`../ally-platform-arch1`) pushes clean-ups to master; the 14 Dec fixes session pushes `[FIX-14DEC]` commits to master. Never touch their worktrees. At the start of each phase and before the PR: `git fetch origin && git merge origin/master` (merge, never rebase), re-run the tests, and tell me if anything conflicts.
7. Own database and ports, off Docker. Model calls share the AI key: keep test runs small.
8. Follow the brief's stops; send each to me and wait. Take sensible defaults on small choices and list them; bring me only decisions that change what a builder sees, what it costs, or how safety works.
9. When done: `CHUNK-MESH2-NOTES.md`, `PR-MESH2.md`, the Progress row; push, open the PR with `gh pr create`, watch CI with `gh pr checks --watch`, fix failures on the branch. **Never merge.**
