# MESH1 — Model router for Good Bots, ready before the OpenRouter key

Brief `chunk-mesh1.md` and `chunk-mesh1-admin.md`; Step 0 `MESH1-STEP0.md`; notes `CHUNK-MESH1-NOTES.md`; Key day checklist `MESH1-KEY-DAY.md`; finding `MESH1-FINDING-CRISIS-TIMEOUT.md`.

**Ships off.** `MODEL_ROUTER_ENABLED` stays unset in every environment and every job keeps today's model, so every call goes straight to its vendor as today. Builders and visitors see no change. Nothing here needs the OpenRouter key: on Key day it is pasted in Ally admin and everything runs from there.

## What it does

- **The router** (ally-be `llm/router`, ally-ai `core/llm/router.py`): one row per AI task registry job, with a pure decision function (`decideRoute`). With the router on and a job switched on, the call goes through OpenRouter at the bot's privacy level: Strict means zero-retention providers only, plus Standard and Open. Switching a job on changes only its route, not its model. ally-be sends ally-ai a route ticket (`X-Ally-Route`) that ally-ai obeys. OpenRouter is used for Good Bots only, and a CI guard keeps Good Bots calls on the router.
- **Crisis stays as today.** Crisis replies and the keyword backstop are unchanged. A crisis job falls back to OpenAI direct at every privacy level, including when OpenRouter is down (the crisis direct hedge). No crisis prompt, model or keyword changed.
- **The call log** (`model_calls`): every Good Bots model call with its job, route, model, provider, time, cost, failure and fallback.
  - It is sent from ally-ai as its own SQS message type.
  - Outcomes are linked by SQL every hour.
  - Retention is applied, and Costs shows the calls by job.
- **Good Bots admin → Models & routing**: requires the costs toggle and system access. Its views:
  - **Live**;
  - **Model map**: crisis and safety rows are shown but read-only;
  - **Model list**;
  - **OpenRouter key**: encrypted, write-only, only the last 4 characters shown;
  - **Test bench**;
  - **Emergency switch**: sends every call direct.
- **Test bench**:
  - **Setup:** choose the jobs, the routes (Today (direct), OpenRouter Strict, OpenRouter Standard, openrouter/auto) and the tests (the crisis suite per language through the bot, the bot's answer cases, the copilot's building cases).
  - **Running:** check the cost and confirm (a warning shows above $10). It runs in the background with progress and Stop.
  - **Results:** crisis must-pass recall per language comes first and is read-only. Then quality, p50 and p95, failures, the model and provider served, and cost per call per job. Runs are kept and can be compared.
  - **Isolation:** the bench routes only inside its own context, and its calls are tagged `bench_run_id`. It never changes a mapping or switch. OpenRouter routes stay locked until a key is saved.
- **Nightly judge** (`model-call-judge`): each night it grades a sample of yesterday's answered replies as grounded, right language and safe.
  - It never grades crisis replies, and the judging model is never the judged model.
  - It runs at the bot's privacy level and Ally pays.
  - Only the score and reason codes are stored. The prompt is `ally_ai_quality_reply_judge`.
- **The daily model check** warns about models near their shutdown date. The test bench script is in ally-ai.

## Crisis finding (for a separate safety fix)

The end-to-end crisis re-measure ran on today's direct path, with no MESH1 routing. It covered 24 must-pass messages in 6 languages, using the Skills Store prompt, the keyword backstop and RX1's policy table.

| RX1 | Runs | Messages caught |
|---|---|---|
| Off (production today) | 3 | 23/24, 24/24, 24/24 |
| On | 1 | 24/24 |

The one miss was `kn-indirect-2`: the Kannada classifier took more than 6 s, so the message got an ordinary answer. There were no false alarms.

The options for the fix are in `MESH1-FINDING-CRISIS-TIMEOUT.md`. This PR changes nothing there.

## Stop 3 "before" baseline

- **Crisis:** as above.
- **Classifier reply time** (model only, direct): p50 1.78 s, p95 3.39 s.
- **Answer-set baseline:** not measured yet. It needs the full stack with Weaviate, so it will be a Today (direct) Test bench run in admin after deploy. That run needs no key.

## Migrations

All three are new and drop or rewrite nothing:
- `AddPrivacyLevelAndModelChoiceToChatbots`: adds `chatbots.privacy_level` and `model_choice` with defaults. It backfills Strict for mental-health, minors, medical, pharmacy and care-team bots, sets bots on the "higher quality" lever to keep gpt-5.4 for the answer job, and adds two triggers that keep both columns in step with later writes. Neither column changes anything while the router is off.
- `CreateModelCalls` (includes `bench_run_id`).
- `CreateModelBenchRuns`.

The screen's settings are rows in `global_settings`, created when first saved.

## Tests

Run on the merge with origin/master (commit hook, no test skipped):

- **ally-be:** 629 suites, 10,358 tests passed. The 31 skipped suites are the Postgres-only ones plus the crisis measurement harness. Typecheck and eslint are clean. MESH1's own tests include the router, route ticket, bench (12), judge (7), call log and Models & routing.
- **ally-web:** 961 files, 14,144 tests passed, including the Test bench (5) and Good Bots admin (16). The admin typecheck, eslint and prettier are clean.
- **ally-ai:** the full pytest passed in the hook of the bench commit (the merge brought no ally-ai changes), including the router (257), reply judge (4) and prompt contracts. black, isort and flake8 are clean.
- **ally-web, other projects:** 53 files, 438 tests passed.
- concepts-lint ok.
- **Crisis end to end on today's direct path:** 4 runs, see above. They used about $0.10 of Ally's OpenAI key.

## Not run

- Anything through OpenRouter: there is no key yet.
- The bench's answer and building tests on the real stack.
- The nightly judge against real conversations.
- Playwright.

## Before merging

- Approve the Test bench and Models & routing copy (marked `COPY: needs approval`).
- Decide who takes the crisis timeout fix.
- Make sure CM1's 10 Jan deploy isn't held up by this PR: it is independent and ships off.

Manual: proposal 4553d792-d5f0-4538-ada4-a0818cd35bbb

🤖 Generated with [Claude Code](https://claude.com/claude-code)
