Paste this into a new Claude Code session opened in `~/Desktop/ally/ally-platform`:

---

Work on chunk FX16, the Copilot and PDF causes from the 16 Dec retest.

1. Create a worktree at `~/Desktop/ally/ally-platform-fx16` on a new branch `fix/agents-v2-fx16` from master. Copy `.env` files from the main checkout, then run `npm ci` in ally-be and ally-web. ally-web commits need Node 22.
2. Read `docs/agents-v2/CONTEXT.md`, then `docs/agents-v2/chunk-fx16.md` and `docs/agents-v2/CAUSES-16DEC.md`. Follow the brief exactly: work in the order A to F, one commit per cause, each with its guard test.
3. Don't touch the safety, sessions or crisis code (chunk SF1 is changing it in parallel), or `ally-be/src/llm/router/` (MESH3-FX).
4. Pause for me on new or changed builder text (`TEXTS-FX16.md`) and on prompt text. Never merge. Open one PR at the end.
5. Don't restart the main Docker stack or other sessions' containers. Run your own ally-be from the worktree on another port if you need a live check.
