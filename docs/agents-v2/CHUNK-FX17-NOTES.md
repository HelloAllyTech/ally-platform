# FX17 notes: root causes of the 17 Dec issue sheet

Brief `chunk-fx17.md`. Sheet `ISSUES-17DEC-MESH-SHEET.md`. Per-finding rows in `FIXES-FX17.md`, texts in `TEXTS-FX17.md`, design questions in `FX17-DESIGN-QUESTIONS.md`.

Branch `fix/agents-v2-fx17`, made from master `a64e4fd360` (PR #656). **MESH3-FX is in it** (PR #654). **RO1 and MESH4 are not**: both are unmerged, in their own worktrees. One commit per cause, tagged `[FX17]`.

## Who owns what while FX17 runs (for the RO1 and MESH4 sessions)

- **FX17 takes `ally-be/src/llm/router/recipe/`** (the rehearsal, the converter, the safety models, the re-read). RO1 doesn't change these files.
- **FX17 takes the Copilot's turn flow and edit semantics** (cause F: request vs answer, refusal reasons, patch-only edits, one "why blocked", per-edit undo). FX17 adds **no** Copilot tools; MESH4 owns new tools and the tool registry. Any registry field change is agreed in each other's notes first.
- **FX17 doesn't touch** `ally-be/src/llm/` outside `recipe/`, the router, `model_calls` or `ally-ai/app/core/llm/` (RO1's). Where a cause needs a change there (D, the run-id part of G), it is a patch note below, done after RO1 merges.

## Sandbox

Off Docker, own ports and database. ally-be `node dist/main` on :8017; Postgres :5417 (`ally_fx17`, specs on `ally_fx17_test`), Redis :6417, LocalStack :4617, Weaviate :8417; ally-ai :3017; admin `vite preview` :8117. `MESH_RECIPE_ENABLED` and `MESH_WALLET_ENABLED` are on in this worktree's `.env` only. Router off. Screenshots (outside the repo): `~/Desktop/ally/test-fx17/`.

## Approved by Shehbaz (17 Dec, "everything approved as per you")

| # | What | Status |
|---|---|---|
| W1 | Migration `1996125000000-RehearsalRecipeHash` (renumbered from 1996120000000 after master took that timestamp) (cause A): one additive nullable column on `chatbot_recipe_rehearsals` | Approved. Run on FX17's sandbox and test databases only; production runs it with the deploy |
| W2 | Texts in `TEXTS-FX17.md` §A (convert button and dialog, below-spend question) | Approved as drafted; code comments say so |
| W3 | Migration `1996135000000-BackfillBotSafetyPack` (renumbered from 1996130000000 after master took that timestamp) (cause B2): gives each bot with no pack on its row its open draft's pack; privacy follows the pack's default through the existing trigger, except where a builder set privacy (an `ai_settings` row in `billing_audit`), which is put back. It prints every bot it changes. On the sandbox: one bot (the M12-1 repro), Standard → Strict | Approved. Only FX17's sandbox and test databases so far. On production it should move MT Saathi 17Dec `1a982f07…` and `276d23b1…` to Strict: read its printed list after the deploy |
| W4 | Childline 1098 in the crisis reply of a good bot about children (India) | Approved; done in cause C (`crisisReply` and the C3 follow-up take `aboutChildren`). The B5 comparison test now pins box = reply with no exception. **RX1 reviewer to confirm** (crisis text) |
| W5 | Texts `TEXTS-FX17.md` §C (C3 crisis follow-up, C4a hand-over with no time, C4b warm lead before a line-only hand-over) | Approved as drafted. **C3 and C4b go to the RX1 reviewer** (crisis-adjacent), flagged in the PR |

## Patch notes for RO1's area

### D. Model end dates and the stuck reply-check model (T16-12): patch notes for RO1's area

Waiting on Shehbaz (brief §4: RO1's area is a pause point). Deadline 14 Jan 2027 (`gpt-4o-mini`'s end date). FX17 changed none of these files.

| # | Change | Files (RO1's) | Guard |
|---|---|---|---|
| D1 | Each allowlisted model gets `retiresOn` (ISO date, from the provider's notice; `gpt-4o-mini`: 2027-01-14). The hourly router check logs a warning, and alerts once a day, for any model in use that retires within 60 days. The admin Model map shows "Retires {date}" on every row whose model has one | the model allowlist / catalogue under `ally-be/src/llm/`, the hourly router check, `ally-ai/app/core/llm/` (it already logs the date for `gpt-4o-mini`; read it from the catalogue instead) | A spec that walks every job default (`ROUTER_TABLE`), every `SAFETY_CATALOGUE` job's model and every stored bot recipe shape, and fails if any uses a model retiring within 30 days of the test's run date |
| D2 | The reply check (`output-screen`) reads its model the way the crisis jobs do: `OutputScreenService` asks the bot's route ticket for its safety model (`resolveSafetyModels`, passed checks only) and passes it to `LlmCompletionService.complete`. Then `SAFETY_CATALOGUE`'s `reply-check` becomes `overridable: true` (FX17 owns that one line in `recipe/safety-catalogue.ts` and will flip it in the same PR as RO1's wiring, never before) | `llm/router/route-ticket.service.ts`, `LlmCompletionService` (a `model` the caller may pass for safety jobs only), `chatbot/safety/output-screen.service.ts` | A spec: a staff model with a passed check reaches the output screen's completion call; one without a passed check doesn't |
| D3 | Move the reply check off `gpt-4o-mini` through the guarded path (`SafetyModelService`: crisis suite in every language, then apply). FX17 benches the candidates on the reply-check set and gives Shehbaz the scores and cost; **he picks**. Not run yet: the bench needs ally-ai on :3017 and costs money (estimate before running; stop above $0.25) | none (the guarded path exists) | The guarded path's own crisis suite |
| D4 | The similarity threshold belongs to the embedding model in the catalogue, not a global constant. Calibrate `text-embedding-3-large` on the existing answer set (estimate first; stop above $0.25). Until it has a threshold, the re-read offer hides 3-large with the server's reason | the embedding catalogue under `llm/`; the re-read offer in `llm/router/recipe/` (FX17's: hides 3-large by the catalogue's missing threshold) | A spec: every embedding model offered for re-reading has a threshold |


## Decisions taken on the brief's defaults

- **D5 (saved part models with routing off): accept and save.** The router being off is no longer a reason a part's model can't be chosen; the part says "Takes effect when model routing is on." from the server's `waitsFor`. `not_routed` and `unpriced` still block. The Copilot's change card gets the same line with F3's card work.

## Found on the way (not FX17's)

- `template-install.pg.spec.ts`: "care_team installs on a fresh assistant" (`care_team_pack_fixed`) and "raises a less strict pack" (the helpline's hours not kept, `"1800-123-4567"` for `"1800-123-4567, open 24 hours"`) fail on the base commit too. Postgres specs are skipped in CI, so nobody saw them. Not touched.

- `kb-book-history.pg.spec.ts` "shows knowledge changes in the History as Live now" fails on this branch's base too: the History summary now ends with the passage text and "Live now.", the spec expects the short form. Not touched.
- A rehearsal with ally-ai down still reported 7 of 8 crisis tests passing on both sides (so "matched"): the keyword backstop answers without ally-ai. The run's verdict is "the two sides agree", which they did. Worth a look in RO1/E: a rehearsal with the classifier unreachable should say so.

## Where this PR stops (18 Dec)

Shehbaz asked to ship what is done as one PR and wait for the next set. In this PR: A, B, C, B4, D, F1–F4.
Not started: F5 (limits on a live bot; the limit card's "Hidden" for the creator), F6 (per-edit undo, leave-page
prompt), G, E, H, I, J, the CL items, the browser pass at 1440 and 390, and the crisis suite plus RX1 risk set.
F2's open item stays open: the copilot refuses a model change without checking the bot's model list.
A machine restart took the sandbox down (Docker), so F3 and F4 are covered by unit and property tests only.
Spend so far: about $0.09 of the $2 cap.
