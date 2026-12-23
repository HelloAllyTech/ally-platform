## FX21: the fixes from the AF1 full test (Part 2)

Notes: `docs/agents-v2/CHUNK-FX21-NOTES.md`.

Fixes the findings from the 22 Dec full test (`MANUAL-TEST-AF1-FULL-RESULTS.md`) that belong to this pass. Part 1 (the hotfix) was #766. One commit per cause:

| Commit | Findings | What changes |
|---|---|---|
| A | TA-9 | Five Good Bots switches are on by default; the Launch page reads every switch's state from the server; `npm run launch:check`; the assistants platform seeder; the mesh launch order (`LAUNCH-MESH.md`, `LAUNCH-CHECKLIST.md`). |
| TA-8 | TA-8 | The fast tier and 19 jobs move from `gpt-4o-mini` (retires 14 Jan 2027) to `gpt-6-luna`, picked from the bench in `FX21-MODEL-BENCH.md`. gpt-4o, gpt-4.1 and gpt-4.1-mini join the retirement list; no waivers left. |
| B | TA-3, 16, 17, 18, 26 | Marathi and the chat's language: a language without approved safety texts goes live **off** (the rest of the bot goes live); better Marathi detection; the Marathi chip asks in Marathi; suggested questions only in the chat's language; a Marathi follow-up text; the hand-back line in the chat's language. |
| C | TA-4, 14, 23, 24 | Held settings are published by Publish changes; the purpose in the builder's own words counts; Parts marks; the organisation's own name on the page. |
| D | TA-7, 10, 11 | A chat flagged for a person stays open for the team when the visitor starts a new chat, and "Waiting for you" lists and counts each waiting chat; "Reply yourself" asks for the responder agreement first instead of showing a 403; demos access no longer 403s a builder, and an open chat no longer refetches itself in a loop. |
| E | TA-15, 22 | PDF text (ActualText, two-column tables, wrapped headers) and Marathi tagging in knowledge. |
| F | TA-19, 28, 29 | The Copilot core's calls are metered and attributed to the bot and its creator; costs under a cent are kept (`cost_micros` takes fractions) and shown, on the budget card and the ledger. |
| G | — | Shutdown backstop, Redis isolation for sandboxes, seeds, admin screen fixes. |

Texts: `docs/agents-v2/TEXTS-FX21.md`, approved 23 Dec. The Marathi safety texts (B1) still wait for the native speaker and the RX1 clinical reviewer, so `mr` stays pending and nothing in B1 reaches a visitor yet.

### Checks run
- Crisis suite end to end, 3 of 3 runs, every language (en, hi, hi-latn, kn, mr, ta), RX1 policy v2 on: 30 of 30 cases each run, no crisis missed, no classifier failure.
- RX1 recorded risk set: 1190 passed.
- ally-be: full jest earlier (all passing after the two expectation updates), tsc and eslint on changed files; after merging master, the affected areas again (2979 passed).
- ally-ai: pytest (4205 passed), flake8.
- ally-web: full test (1038 + 56 files passed), typecheck, eslint and prettier on changed files, admin build, bot page size (71.6 of 100 KB).

### Deploying
- **Migration** `1996520500000-ModelCallCostFractionalMicros`: `model_calls.cost_micros` becomes `numeric(20,3)`. It rewrites the table, so it locks `model_calls` while it runs.
- **Switches:** the five Good Bots switches are on unless set to `false`. Run `npm run launch:check` in ally-be after the deploy.
- **Models:** check that production doesn't set `LLM_FAST_MODEL` (or ally-ai `TRANSLATE_MODEL` / `RISK_MODEL`) to `gpt-4o-mini`, which would override the move.
- **ally-ai:** `router_table.json` regenerated (three copilot-graph tasks metered).

### Not in this PR
- TA-5, 6, 12, 13 are AF2's.
- Stop 3 (custom-login migration, option A or B) is still open.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
