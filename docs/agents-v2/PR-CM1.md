# CM1: the crisis classifier moves off gpt-4o-mini before it shuts down; shutdown and failure alerts

Brief `chunk-cm1.md`; notes `CHUNK-CM1-NOTES.md`; inventory `CM1-INVENTORY.md`; production check `CM1-PROD-CHECK.md`.

## Why

OpenAI shuts down gpt-4o-mini (with gpt-4o, gpt-4.1 and gpt-4.1-mini) on **14 Jan 2027**. The crisis classifier's code default is gpt-4o-mini. If production runs on that default, every classifier call fails from 14 Jan and only the keyword rules remain.

## What it does

- **The crisis check runs on gpt-6-luna** (`KNOWLEDGE_AGENT__CRISIS_MODEL`, and the two crisis rows in the AI task registry). On the crisis suite and basics, 3 runs of 3 (1,188 calls), it missed no crisis in any of the 6 languages; gpt-4o-mini missed 30 suite calls in hi, hi-latn, ta and kn. Its p95 is 2.3 s and it costs about $0.00008 a call, against gpt-4o-mini's $0.00021. Approved by Shehbaz at Stop 1. The full table is in the notes.
- **A model that's shutting down can't go unnoticed.** At start-up and daily, ally-ai checks its own model settings and ally-be checks the task defaults, live Skills Store models and active LLM configs, all against OpenAI's model list. A model inside 30 days of its `shutdown_date`, past it, or missing from the list alerts Slack. So does a check that fails.
- **Crisis classifier failure alert.** More than 25% of crisis checks failing in 15 min (with at least 10 checks) alerts Slack, at most once an hour, with counts only and never message text.
- **Prices** for gpt-6-luna and gpt-5.6-luna. FX2's prefix rule is untouched.
- **Every use of a 14 Jan model is listed** (`CM1-INVENTORY.md`). The ones not moved here each have a proposed owner and a date before 14 Jan in the notes.

**Unchanged:** crisis replies and when they're sent, the keyword backstop (run first, and still the answer when the classifier fails), and the 6 s budget with its retry.

## Tests

- ally-ai: `tests/core/test_model_shutdown.py`, 8 tests. They cover the 30-day alert, a later or missing date, gone, other providers, settings collected, the check alerting, a failed check alerting, and a classifier error returning `failed` so the keyword rules stand. The full suite passed in the commit hook.
- ally-be: `model-shutdown.util.spec.ts`, `model-shutdown.service.spec.ts`, `crisis-classifier-health.spec.ts` and the pricing spec. The full jest run passed 7,371. Its one failure, `rate-limited-routes.spec.ts`, was a 300 s timeout under laptop load and passes alone (22/22). Typecheck and eslint are clean.
- The crisis suite ran 3/3 on gpt-6-luna with 0 misses in every language (`ally-ai/scripts/crisis_model_compare.py`).
- **Not run:** Playwright; the production check (Shehbaz).

## Before merging and deploying (before 10 Jan)

- Shehbaz runs `CM1-PROD-CHECK.md`. If a Skills Store row pins the crisis prompts to gpt-4o-mini, edit it to gpt-6-luna; the code default doesn't reach past it.
- After the deploy, the llm_usage query in that file should show `whatsapp-crisis-classify` on gpt-6-luna.
- Expect "Model shutting down" alerts from 15 Dec for every 14 Jan model still configured. That's intended, until the owners in the notes move them.

Manual: proposal 8c03e4f4-0773-4348-83ab-d51a6a862c53

🤖 Generated with [Claude Code](https://claude.com/claude-code)
