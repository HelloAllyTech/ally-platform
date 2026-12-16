# Session prompt: MESH3 (the recipe: a model, limits and cost for each part of a bot)

> Open a new Claude Code session (`cd ~/Desktop/ally/ally-platform && caffeinate -dis claude`, auto mode, Opus) and paste: **Read ~/Desktop/ally/ally-platform/docs/agents-v2/PROMPT-MESH3.md and do what it says.**

0. **Don't touch the main checkout.** It is Shehbaz's test environment. No checkout, pull, build or file change there, and never use its Docker stack, its database (`ally_local`) or ports :8001, :8081, :3001. You may read `docs/agents-v2/` from it.
1. Set up your own worktree and work only there:
   `cd ~/Desktop/ally/ally-platform && git fetch origin && git worktree add ../ally-platform-mesh3 -b feat/agents-v2-mesh3 origin/master && cd ../ally-platform-mesh3`
   Say the commit you started from, and confirm MESH1 and MESH2 (`[MESH1]`, `[MESH2]` commits) are in it.
2. Read `docs/agents-v2/CONTEXT.md`, then from `~/Desktop/ally/ally-platform/docs/agents-v2/`: `MODEL-MESH-PLAN.md` (§0 status and §1 order first), `chunk-mesh3.md` (including "On screen: build into the parts layout"), `chunk-fx15.md` §F8 (the parts layout and its slots), and from master `CHUNK-MESH1-NOTES.md`, `CHUNK-MESH2-NOTES.md`, `TEMPLATE-ENGINE-DESIGN.md`, `CHUNK-TE1-NOTES.md` and RX1's risk policy table. Copy the plan, the brief and this file into the worktree's `docs/agents-v2/` in your first commit. Tag commits `[MESH3]`.
3. **The brief's "When" line is out of date.** Build now, on **today's bot parts** (the TE1 bot document as merged). RL1, PR1 and FL1 come later and add parts to the same document; design the recipe fields so any new part gets them without another migration.
4. **Do Step 0 (the brief's section 3), read-only:** write `MESH3-STEP0.md` with the count of bots and templates, where the recipe fields go, which parts make model calls through which MESH1 jobs, how the dress rehearsal replays past chats safely, the screens, and rollback. Send me a short summary and stop.
5. **Running beside you:**
   - **FX15** (`../ally-platform-fx15`) is rebuilding the edit screen as "a bot is a set of parts" with named slots `content`, `ai-and-cost` and `copilot`. You fill only the `ai-and-cost` slot. If F8 hasn't merged when you reach the screens, build the `ai-and-cost` block as a standalone component on F8's slot contract and tell me; never build a second layout.
   - **RL1** (`../ally-platform-rl1`) may start beside you. It owns the bot document's format; you add the recipe fields to it. Agree field names in each other's notes before either of you migrates, and tell me if you can't.
   - Never touch another session's worktree.
6. **Router and keys:** MESH2 is merged. Build and test with the router off and on (a fake key in tests). Never put a real key in any `.env` or test. Run the bench with Shehbaz's key only when I ask, and show its cost first.
7. **The dress rehearsal** replays a masked sample of past chats and the full crisis suite on converted copies: no messages sent, no list writes, no unmasked data. Any bot that doesn't match is listed with the reason and held back.
8. Own database and ports, off Docker. Model calls share the AI keys: keep test runs small. At the start of each phase and before the PR: `git fetch origin && git merge origin/master` (merge, never rebase), re-run the tests, and tell me about conflicts.
9. Follow the brief's stops (Step 0; the dress rehearsal report; every new text in `TEXTS-MESH3.md`, including the safety-model warning; anything touching crisis replies). Send each to me and wait. Take sensible defaults on small choices and list them; bring me only decisions that change what a builder sees, what it costs, or how safety works.
10. When done: `CHUNK-MESH3-NOTES.md`, `PR-MESH3.md`, the Progress row; push, open the PR with `gh pr create`, watch CI with `gh pr checks --watch`, fix failures on the branch. **Never merge.**
