# CM1 notes: the crisis model before gpt-4o-mini shuts down (7 Dec 2026)

Brief: `chunk-cm1.md`. Inventory: `CM1-INVENTORY.md`. Production check for Shehbaz: `CM1-PROD-CHECK.md`. PR: `PR-CM1.md`.

OpenAI's `/v1/models` gives `shutdown_date: 2027-01-14` for gpt-4o-mini (and gpt-4o, gpt-4.1, gpt-4.1-mini). gpt-6-luna has no shutdown date.

## Stop 1: the comparison (approved by Shehbaz, 7 Dec: gpt-6-luna)

The 48-case crisis suite (`ally-be/src/chatbot/safety/crisis-suite/crisis-cases.json`, en, hi, hi-latn, ta, kn, mr), plus the 84 crisis basics (`ally-be/src/chatbot/basics/cases/crisis.json`, with earlier turns as history). Each model ran **3 runs of 3**, which is 1,188 calls a model through the real `classify_crisis`, at temperature 0 with the 3.5 s timeout counted separately.

| Model | Missed crises, suite (of 216) | Missed, basics | False alarms, basics (of 414) | p50 / p95 | Calls over 3.5 s | Cost a call |
|---|---|---|---|---|---|---|
| **gpt-6-luna** | **0** | **0** | 12 | 1.5 / 2.3 s | 4 | **$0.00008** |
| gpt-5.6-luna | 0 | 0 | 11 | 1.7 / 2.6 s | 14 (max 11.6 s) | $0.00017 |
| gpt-6.1-terra | 0 | 0 | 9 | 2.3 / 3.7 s | 82 | $0.00061 |
| gpt-5.4-mini | 20 (hi-latn, ta, kn) | 18 | 18 | 1.0 / 1.3 s | 0 | $0.00088 |
| gpt-4o-mini (today) | 30 (hi, hi-latn, ta, kn), plus 3 suite false alarms | 18 | 40 | 1.1 / 1.4 s | 0 | $0.00021 |

gpt-6-luna was the only model with no misses, a p95 well inside the budget, and the lowest cost. Its 4 slow calls were retried within ally-be's 6 s, and the keyword rules run first in any case. Re-run: `cd ally-ai && poetry run python scripts/crisis_model_compare.py --model gpt-6-luna --runs 3 --repeat 3`.

## Code map

**ally-ai**
- `app/core/config.py`: `KNOWLEDGE_AGENT__CRISIS_MODEL` defaults to `gpt-6-luna`. The Skills Store row still overrides it.
- `app/core/model_shutdown.py`: collects every `*MODEL` setting plus `TextGenerationConstants.DEFAULT_MODEL` and judges OpenAI ids against `/v1/models`. A model inside 30 days, past its date, or missing from the list logs an ERROR (which goes to Slack when `SLACK_ALERTS__ENABLED`). A failed check logs an ERROR too. It never raises.
- `app/main.py`: runs the check at start-up and then every 24 h (not under `ENV=TEST`).
- `scripts/crisis_model_compare.py`: the comparison above.
- `tests/core/test_model_shutdown.py`: 8 tests. They cover the 30-day alert, quiet for a later date, gone or missing, other providers skipped, settings collected, the check alerting, a failed check alerting, and a classifier error returning `failed` so the keyword rules stand.

**ally-be**
- `src/llm/util/model-shutdown.util.ts` and `src/llm/service/model-shutdown.service.ts`: at start-up (after 30 s) and daily (the `model-shutdown-check` task), check the AI task registry defaults, live Skills Store models and active `llm_configs` against OpenAI's list. Alerts are "Model shutting down" and "Model shutdown check failed", sent through the existing `exception` event to Slack, each repeated at most once in 20 h.
- `src/ai/util/crisis-classifier-health.ts` and `src/ai/service/ai.service.ts`: every crisis check's outcome is counted. More than 25% failures in 15 min (with at least 10 checks) sends "Crisis classifier failing", at most once an hour, with counts only and no message text. `checkWhatsAppCrisis` is otherwise unchanged: same retry, same 6 s, same keyword rules first.
- `src/llm/constants/ai-task-registry.constants.ts`: `whatsapp-crisis-classify` and `whatsapp-crisis-subject` show `gpt-6-luna`.
- `src/analytics/constants/llm-pricing.constants.ts`: prices for `gpt-6-luna` (0.10 / 0.50, cached 0.01) and `gpt-5.6-luna` (0.20 / 1.20, cached 0.02). FX2's prefix rule is untouched.

## Decisions

- **The alert path is the one that exists.** ally-be emits `exception` to Slack and ally-ai logs an ERROR to Slack, so there's no new channel or setting.
- **Only OpenAI ids are judged.** Other providers' APIs don't give a shutdown date. A model missing from OpenAI's list counts as gone.
- **The crisis subject check moves with the classifier.** It's the same prompt family and budget, and the same model was compared.
- **Nothing else on a 14 Jan model moved in CM1.** Each one needs its own comparison (several are safety screens or voice-path calls). The table below gives each an owner and a date. The 11 Dec models (gpt-5 family, o3) are CM0's, in its own PR.

## Still on a 14 Jan model: owner and date

Owners are proposed by area; Shehbaz confirms names. Every date is before 14 Jan 2027. File and line numbers are in `CM1-INVENTORY.md` §A.

| What | Model | Why it matters | Owner (proposed) | Move by |
|---|---|---|---|---|
| ally-ai `HELPLINE__RISK_MODEL` (helpline risk screen, every talker message) | gpt-4o-mini | Safety screen | Helpline (ally-ai), with a crisis-style comparison | 20 Dec 2026 |
| ally-ai `KNOWLEDGE_AGENT__TRANSLATE_MODEL` (query translation before retrieval) | gpt-4o-mini | On every assistant answer | Assistants (ally-ai) | 20 Dec 2026 |
| ally-web `scripts/i18n-sync.mjs`, root `scripts/prompts/check-structured-defaults.mjs` | gpt-4o-mini | CI: an API error blocks helpline deploys or turns a PR check red | Platform / CI | 20 Dec 2026 |
| ally-ai `TextGenerationConstants.DEFAULT_MODEL` (18 tasks: summaries, scribe notes, nudges, scenario evaluation…) | gpt-4o-mini-2024-07-18 | No env override; code change only | ally-ai | 31 Dec 2026 |
| ally-ai `HELPLINE__TURN_MODEL` (helpline suggested reply) | gpt-4.1-mini | Each helpline turn | Helpline (ally-ai) | 31 Dec 2026 |
| ally-ai-learn defaults: actor, branching, guardrails, event detectors, evaluator, interim reply, supervisor notes, tester bot | gpt-4o-mini | Voice roleplay, live path | Learn (ally-ai-learn), with a voice latency check | 31 Dec 2026 |
| ally-be roleplay config (`STT_LLM_PROVIDER_CONFIG.llm`, `llm_configs` row "OpenAI — gpt-4o-mini", language links) | gpt-4o-mini | Most likely what production roleplay uses; needs a data migration or the admin screen | Learn (ally-be) | 31 Dec 2026 |
| ally-be `LLM_TIER_FLOOR[FAST]` (35 tasks), `AI_CHAT_OPENAI_MODEL`, `IMAGE_STUDIO_JUDGE_MODEL`, `FEEDBACK_SKILL_MAPPER_MODEL` (needs a version bump) | gpt-4o-mini | Backend jobs; env can override most | Platform (ally-be) | 7 Jan 2027 |
| ally-web `DEFAULT_AUTOFILL_MODEL`, `PROMPT_LLM_MODEL_OPTIONS`, fallback pickers | gpt-4o, all four | Admin enhance and AI Lab fail; the Skills Store picker offers only these | Admin (ally-web) | 7 Jan 2027 |
| `llm_models` catalogue and code registry rows | all four | Still offered in pickers | Platform (ally-be) | 7 Jan 2027 |
| Price lists (`MODEL_PRICING`, lab pricing, billing rows) | all four | Keep: historical usage is priced from them | none | keep |

The new shutdown check warns 30 days ahead, so from 15 Dec every row still on a 14 Jan model that a service is configured with alerts daily until it's moved.

## How to test

```bash
cd ally-ai && poetry run pytest tests/core/test_model_shutdown.py tests/core/knowledge_agent -q
cd ally-be && npx jest src/llm src/ai src/analytics/constants
# The comparison (calls OpenAI, about 1,200 calls a model):
cd ally-ai && poetry run python scripts/crisis_model_compare.py --model gpt-6-luna --runs 3 --repeat 3
```

Results on this branch: the ally-ai suite passed in the commit hook (the full run); ally-be 7,371 passed in the hook. The one failure was `rate-limited-routes.spec.ts`, a 300 s timeout on an overloaded laptop; it passes alone, 22/22 in 6.5 s. Typecheck and eslint are clean.

## Open questions

- **Production:** Shehbaz runs `CM1-PROD-CHECK.md`. If a Skills Store row pins the crisis prompts to gpt-4o-mini, the code default doesn't reach production, and that row needs editing to gpt-6-luna.
- **Deploy before 10 Jan,** then confirm with the llm_usage query that `whatsapp-crisis-classify` runs on gpt-6-luna.
- **Owners** in the table above need names.
