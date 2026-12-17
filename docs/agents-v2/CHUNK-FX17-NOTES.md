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
| W1 | Migration `1996120000000-RehearsalRecipeHash` (cause A): one additive nullable column on `chatbot_recipe_rehearsals` | Approved. Run on FX17's sandbox and test databases only; production runs it with the deploy |
| W2 | Texts in `TEXTS-FX17.md` §A (convert button and dialog, below-spend question) | Approved as drafted; code comments say so |
| W3 | Migration `1996130000000-BackfillBotSafetyPack` (cause B2): gives each bot with no pack on its row its open draft's pack; privacy follows the pack's default through the existing trigger, except where a builder set privacy (an `ai_settings` row in `billing_audit`), which is put back. It prints every bot it changes. On the sandbox: one bot (the M12-1 repro), Standard → Strict | Approved. Only FX17's sandbox and test databases so far. On production it should move MT Saathi 17Dec `1a982f07…` and `276d23b1…` to Strict: read its printed list after the deploy |
| W4 | Childline 1098 in the crisis reply of a good bot about children (India) | Approved; done in cause C (`crisisReply` and the C3 follow-up take `aboutChildren`). The B5 comparison test now pins box = reply with no exception. **RX1 reviewer to confirm** (crisis text) |
| W5 | Texts `TEXTS-FX17.md` §C (C3 crisis follow-up, C4a hand-over with no time, C4b warm lead before a line-only hand-over) | Approved as drafted. **C3 and C4b go to the RX1 reviewer** (crisis-adjacent), flagged in the PR |

## Patch notes for RO1's area

(Added per cause.)

## Decisions taken on the brief's defaults

(Added per cause.)

## Found on the way (not FX17's)

- `template-install.pg.spec.ts`: "care_team installs on a fresh assistant" (`care_team_pack_fixed`) and "raises a less strict pack" (the helpline's hours not kept, `"1800-123-4567"` for `"1800-123-4567, open 24 hours"`) fail on the base commit too. Postgres specs are skipped in CI, so nobody saw them. Not touched.

- `kb-book-history.pg.spec.ts` "shows knowledge changes in the History as Live now" fails on this branch's base too: the History summary now ends with the passage text and "Live now.", the spec expects the short form. Not touched.
- A rehearsal with ally-ai down still reported 7 of 8 crisis tests passing on both sides (so "matched"): the keyword backstop answers without ally-ai. The run's verdict is "the two sides agree", which they did. Worth a look in RO1/E: a rehearsal with the classifier unreachable should say so.
