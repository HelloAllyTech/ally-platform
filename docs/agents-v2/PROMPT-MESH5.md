# Session prompt: MESH5 (shelf, four starter helpers, designer and shared model wisdom)

> Open a new Claude Code session (`cd ~/Desktop/ally/ally-platform && caffeinate -dis claude`, auto mode, Opus) and paste: **Read ~/Desktop/ally/ally-platform/docs/agents-v2/PROMPT-MESH5.md and do what it says.**
> Start it once RO1 and MESH4 are merged (PL1 too, ideally).

0. **Don't touch the main checkout.** Shehbaz is testing master by hand there while you work. No checkout, pull, build or file change there, never use its Docker stack, its database (`ally_local`) or ports :8001, :8081, :3001, and never push to master. You may read `docs/agents-v2/` from it. Pick your own free ports and your own database, and say which in your first message.
1. Set up your own worktree and work only there:
   `cd ~/Desktop/ally/ally-platform && git fetch origin && git worktree add ../ally-platform-mesh5 -b feat/agents-v2-mesh5 origin/master && cd ../ally-platform-mesh5`
   Say the commit you started from, and confirm MESH1–MESH4, RO1 and (if merged) PL1 are in it.
2. Read `docs/agents-v2/CONTEXT.md`, then from `~/Desktop/ally/ally-platform/docs/agents-v2/`: `MODEL-MESH-PLAN.md` and `chunk-mesh5.md` (§7 holds Shehbaz's decisions), and the files the brief names. Copy the plan, the brief and this file into the worktree's `docs/agents-v2/` in your first commit. Tag commits `[MESH5]`.
3. **Do Step 0 (the brief's §3), read-only:** write `MESH5-STEP0.md` and send me a short summary and stop.
4. **The decisions in §7 are made**, including the four starter helpers (§2c) and "Suggest to Ally" and public benchmarks (§2d). Don't reopen them; bring me only new questions that change what a builder sees, what it costs, or how safety works.
5. **Running beside you:** other sessions may be running (FX17, AF1, RL1). Never touch their worktrees. If PL1 hasn't merged when you reach the screens, build the shelf picker on PL1's slot contract as a standalone component and tell me; never build a second layout. At the start of each phase and before the PR: `git fetch origin && git merge origin/master` (merge, never rebase), re-run the tests, and tell me about conflicts.
6. **Keys and spend:** never put a real key in any `.env` or test. Model spend under $5 without asking; show the cost before anything over $0.25.
7. **Tests on past chats** send nothing, write nothing and use masked data. Crisis suite and RX1 risk set 3 of 3, every language, before the PR.
8. Own database and ports, off Docker. Every new switch is off by default.
9. Follow the brief's stops; send each to me and wait, carrying on with the next item while you wait. Take sensible defaults on small choices and list them.
10. When done: `CHUNK-MESH5-NOTES.md`, `PR-MESH5.md`, the Progress row; push, open the PR with `gh pr create`, watch CI with `gh pr checks --watch`, fix failures on the branch. **Never merge, never force-push.**
