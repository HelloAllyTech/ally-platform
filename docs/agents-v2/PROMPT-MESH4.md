# Session prompt: MESH4 (model and cost tools in the Copilot)

> Open a new Claude Code session (`cd ~/Desktop/ally/ally-platform && caffeinate -dis claude`, auto mode, Opus) and paste: **Read ~/Desktop/ally/ally-platform/docs/agents-v2/PROMPT-MESH4.md and do what it says.**

0. **Don't touch the main checkout.** A full test is running there now. No checkout, pull, build or file change in it, and never use its Docker stack, its database (`ally_local`) or ports :8001, :8081, :3001. You may read `docs/agents-v2/` from it.
1. Set up your own worktree and work only there:
   `cd ~/Desktop/ally/ally-platform && git fetch origin && git worktree add ../ally-platform-mesh4 -b feat/agents-v2-mesh4 origin/master && cd ../ally-platform-mesh4`
   Say the commit you started from, and confirm MESH3, every FX15 family and MESH3-FX are in it.
2. Read `docs/agents-v2/CONTEXT.md`, then from `~/Desktop/ally/ally-platform/docs/agents-v2/`: `chunk-mesh4.md` (updated 17 Dec; it wins over older notes), `MODEL-MESH-PLAN.md`, and the notes it lists in its header. In your first commit, copy `chunk-mesh4.md` and this file into the worktree's `docs/agents-v2/`. Tag commits `[MESH4]`.
3. **Step 0, before code:** write in `CHUNK-MESH4-NOTES.md` how each row of the brief's §0 table looks in the code today (file and function), and anything missing from it (for example, if the registry has no level field). Then post **Stop 1**: the tool list with each tool's level, change sentence, undo, and the test-cost threshold. Start building while you wait for my answer.
4. **Build on what's there.** One tool registry, one cost function, one sample selector, `recipe.parts.*` as the truth. If you find you need a second version of any of them, stop and tell me why instead.
5. **Router stays off.** Build and test on the direct path (brief §4). Don't change `ally-be/src/llm/`, the router or `model_calls` without asking me.
6. **Only pause for me** at the brief's §5 stops. New builder text goes into `TEXTS-MESH4.md` first, in English, Hindi and Hinglish. Carry on with the next item while you wait.
7. Test in a browser yourself on the **compiled build** (`nest build && node dist/main`), at 1440, 1024 and 390, inside the parts layout, with `MESH_COPILOT_MODELS_ENABLED`, `MESH_RECIPE_ENABLED` and `MESH_WALLET_ENABLED` on in your own `.env` only. Use MT bots in your own database. Model spend under $2; show the cost before anything over $0.25.
8. **Master is protected.** At the end: crisis suite and RX1 risk set (3 of 3, every language), the request-set cases, `git fetch origin && git merge origin/master` (merge, never rebase), re-run the tests, push, open the PR with `gh pr create`, watch CI with `gh pr checks --watch` and fix failures on the branch. **Never merge, never force-push.**
9. When done: `CHUNK-MESH4-NOTES.md` (including the router-on cases still to run), `TEXTS-MESH4.md`, `PR-MESH4.md`, the Progress row. Then send me a 10-line summary.
