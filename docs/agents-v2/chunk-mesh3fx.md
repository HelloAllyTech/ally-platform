# Chunk MESH3-FX — root causes of the 16 Dec MESH3 by-hand findings

> Brief for Claude Code, given by Shehbaz on 16 Dec 2026. Branch `fix/agents-v2-mesh3fx` from master `684cb4c49` (MESH3, #652, is in it). Tag commits `[MESH3-FX]`.
> Read `CONTEXT.md`, `chunk-mesh3.md`, `CHUNK-MESH3-NOTES.md` and `TEXTS-MESH3.md` first.
> Work by cause, not by finding, in the order A, B, C, D, E. For each cause: reproduce it on the compiled build (`nest build && node dist/main`), name the cause, fix it at the cause, add the check that guards it, test it, commit it, and write its rows in `FIXES-MESH3.md`.
> Fix the decision that caused the bug, not the place it showed up. No `require()` swaps for the dynamic imports, no hand SQL for Hariyali, no string patches for labels or prices. Where an earlier fix was a patch over the same cause (such as "hide on 404"), replace it.
> **Pause for Shehbaz before:** a migration; new or changed builder text (add it to `TEXTS-MESH3.md` first); any change in `ally-be/src/llm/`, the model router or `model_calls`. Carry on with the next cause while waiting.
> Flags (`MESH_RECIPE_ENABLED`, `MESH_WALLET_ENABLED`, the router) on only in the session's own `.env`. The OpenRouter key has about $0.24 left: no tests with the router on.

## Findings (by-hand run, master 684cb4c49)

- **M3-1** dynamic `await import('src/…')` breaks under `node dist/main`: `recipe-builder.controller.ts:141` and `:160` (every Save returns 500 and shows the raw error), `knowledge-reread.service.ts:142`, `recipe-rehearsal.service.ts:467`.
- **M3-2** a re-read that fails before its loop leaves `recipe.embedding.pending` set for good: "0 of 3" forever, 409 on every retry, mirroring to 3-large keeps going, no stale timeout. Progress counts documents but the estimate counts passages. MT Hariyali (`d833ce26-8853-4bac-9b22-087e286bfc23`) is stuck.
- **M3-3** the copilot is offered `set_ai_and_costs`, but `assistant-copilot-tools.service.ts` never dispatches it (missing from the case list at lines 1366–1388), so it returns `unknown_tool`. Also the model targeted `modelChoice.groups.documents` instead of `recipe.parts.knowledge`. Root of M12-17.
- **M3-4** the Safety block (and the admin view) shows raw job ids. The approved label `chatbot-crisis-check` "isn't a safety job" on the server.
- **M3-5** with the router off, the pickers are greyed out with no reason shown. `output-screen` can be changed, but its override isn't wired.
- **M3-6** with the flag off, the admin Safety models and Dress rehearsal views still draw (one shows an error, the other fails with a silent 404).
- **M3-7** the rehearsal cost about $0.077, but `cost_micros` is 0. The plan counted 5 past messages for a bot with 0 user messages. "1 bots". The report leaves out the crisis test count and the skipped replies.
- **M3-8** cost lines disagree (MESH2 card $0.0004 vs part $0.0036, see M12-14). The re-read estimate shows "$0.0000". `gpt-5.6-luna` and `gpt-6.1-terra` have no price. Languages calls the translation default "the bot's default".

## Causes and fixes

**A. Tests don't run the code production runs (M3-1).** Do this first; it's a blocker.
1. Remove the dynamic imports. Find out why each one exists (most likely a circular import) and fix that cycle: inject through the Nest module (`forwardRef` only where the cycle is real, with a comment), or move the shared code into a module both sides can import statically.
2. Add an ESLint rule that fails on any dynamic import of a `src/` path.
3. Add a CI job that runs `nest build`, starts `node dist/main` against a test DB, and smoke-tests health, Save on a draft, a re-read start and a rehearsal plan.
4. Add one global exception filter: builders get a plain message and a request id, and the stack goes to the log only. If FX15 already added one, route these routes through it.

**B. Job lifecycle (M3-2).**
1. Make a re-read a job record (or the existing queue's record) with a state (queued → running → succeeded | failed | cancelled), a lease (`lease_expires_at`, renewed while it works) and a count of passages done out of total.
2. Put the whole of `run()` in try/finally, so any exit that isn't success writes failed with the reason. Add a sweeper, on startup and on a timer, that marks running jobs with an expired lease as failed.
3. The 409 check, the progress line and `embeddingMirrorsFor` read the job, not the marker.
4. The estimate and the progress both count passages, using one function.
5. A failed re-read shows plainly in the block, with "Try again".
6. Add a one-time migration that turns any existing `recipe.embedding.pending` into a failed job and removes the marker. This is a pause point. Hariyali getting unstuck is the proof.

**C. One source for each list (M3-3, M3-4, M3-5, prices).**
1. Copilot tool registry: each tool is defined together with its handler, and the list offered to the model is built from the registry. Add a test that every tool offered dispatches.
2. Make `recipe.parts` the one place a part's model lives when the recipe is on, and work out the MESH2 groups from it. The tool schema takes part ids from an enum built from the bot's own recipe.
3. One safety catalogue that the server and the UI both import: builder label → router jobs → overridable. The UI renders labels only. The server refuses overrides on entries that aren't overridable (so `output-screen` is refused for now).
4. Add a test, or a check when the allowlist loads, that fails if an allowlisted model has no price. Add the two missing prices at their source.

**D. The server decides and the client shows it (M3-5, M3-6, Languages).**
1. A flags endpoint (or a field on the config payload) that gates both the builder blocks and the admin nav and routes. Remove the hide-on-404 logic.
2. The model options endpoint returns `available` and `reason` for each option, and the picker shows the reason.
3. The fallback resolver (part → bot → job default) returns the source along with the value, and labels are written from the source.

**E. One cost function (M3-7, M3-8).**
1. One estimator for part, bot and re-read cost, formatted with significant figures ("under $0.0001"). Close M12-14 if it has the same cause.
2. Actual cost is the sum of `model_calls` by run id. Pause before touching `model_calls` or `llm/`.
3. The plan and the run share one sample selector, which counts user messages.
4. Build the report from the run record: crisis tests run and passed, replies skipped and why, cost, and i18n plurals.

**Not MESH3, just report these:** a balance check blocks a read-only view (Saathi Settings, "How it works"); M12-2 (routed OpenRouter calls fail with 400) and the low key balance block the rest of the testing.

## Done when

- A–E are fixed, one commit per cause, each with its guard.
- The dist smoke job is green.
- The by-hand run is repeated on the compiled build, including a re-read killed halfway to prove the sweeper.
- The crisis suite and RX1 risk set pass in every language.
- `FIXES-MESH3.md` has a row for each finding (cause, fix, guard, re-test).
- The PR is open with CI green. **Never merge.**
