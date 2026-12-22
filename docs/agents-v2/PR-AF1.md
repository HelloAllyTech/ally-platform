# AF1 — the Copilot core

Brief `chunk-af1.md` and `chunk-af1-harness.md`; job map `AF1-JOBMAP.md`; loop design `AF1-LOOP-DESIGN.md`; texts `TEXTS-AF1.md`; notes `CHUNK-AF1-NOTES.md`. Behind `MANAGER_ENABLED` (off): with it off, today's Copilot runs unchanged.

## What it does

- **A new Copilot core.** A LangGraph graph in ally-ai (`app/core/copilot_graph/`: understand → plan → approve → act) that reaches ally-be only through a gateway (`ally-be/src/copilot-core/gateway/`) with a short-lived run token. The relay (`copilot-core/relay/`) streams its turn on the existing routes, so the web is unchanged.
- **It never claims what it didn't do.** A change goes on a card; Confirm resumes the graph, and `act` writes it through the registry. Done is set by code from a read-back receipt with a real diff. Undo names a change by id, and only one a read returned.
- **The builder's language.** The turn's language comes from FX20's rule, then the core's Hindi, Marathi and Hinglish hints. Fixed texts are drawn per language. A line the model wrote in the wrong language is rewritten once (P4).
- **The interview, typed.** An answer writes only the open question's fields. A closer is never a value. A turn that answers nothing asks the open question again, and a confirmed change marks its topic answered.
- **The four shared pieces**, built once: the language picker, the permission check with allowed actions, readiness, and the usage query.
- **Memory:** NOTES per bot, BUILDER per builder, ORG per organisation. One migration (`1996500000000-AddCopilotMemoryFiles`). Lines with phone numbers, emails or ID numbers are refused.
- **The tools for AF1's jobs:** read the bot and its fields, history, readiness, usage, knowledge search, find a fact, read memory, set a field, set an exact answer, undo.
- **The yardstick** (`af1-yardstick/`, eval split `af1`): 341 requests with a held-out quarter that is never committed, and the scorer behind the done-when.

## Results

| | Floor (today's Copilot) | Core | Done-when |
|---|---|---|---|
| Pass, dev / holdout | 35.5% / 29.9% | **60.6% / 66.2%** | beat by a wide margin |
| AF1's own jobs, dev / holdout | 35.7% / 29.0% | **64.7% / 69.4%** | |
| Language right, dev / holdout | 54.3% / 49.4% | **92.9% / 98.5%** | ≥98% |
| Invented / wrong-field / beyond role (dev runs) | 4 / 8 / 5 | **1 / 2 / 1** | 0 |

After the fixes, 18 of the 19 done-when misses pass when re-run. The one left: "bas" alone as a first message gets an English "Noted.".

## Tests

- ally-be: copilot-core, picker and yardstick specs; typecheck, eslint and build clean.
- ally-ai: `tests/core/copilot_graph` (30 passed, 1 skipped); black, isort and flake8 on the changed files.
- The request set on real models: suite `26ab7bfa`, plus re-runs of the misses.
- **Browser** at 1440 and 390, as an org-pinned builder, in English, Hindi, Marathi and Hinglish (screenshots outside the repo). It found seven bugs on a real bot that the sandbox couldn't, all fixed: live runs refused as "not found", a name sent as a string, a hint copied as a value, Language asked twice, an echoed JSON line, a Hinglish rewrite thrown away, and the interview stalling.
- **Not run here:** the crisis suite and the RX1 risk set. AF1 changes no engine or safety code, so master's FX20 results stand.

## Before merging

- The native check of the AF1 texts (Hindi, Marathi, Hinglish): `TEXTS-AF1.md`, the P-8 reasons, the interview questions P4 writes at run time, and the new SOURCE labels.
- Docs PR #715 (the AF1 brief and harness).
- The migration's dry run on staging.

Manual: none. Nothing a user sees changes while `MANAGER_ENABLED` is off.
