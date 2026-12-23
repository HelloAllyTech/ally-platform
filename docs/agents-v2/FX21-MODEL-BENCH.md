# FX21 Stop 5: a replacement for gpt-4o-mini (TA-8)

gpt-4o-mini shuts down on **14 Jan 2027**. 19 jobs still use it, and their waiver lapses on 7 Jan. Two of them are safety jobs, so they were measured first. Run on 23 Dec 2026, OpenAI direct, 3 runs each. Script: `ally-ai/scripts/fx21_safety_model_compare.py` (cost $0.18).

- **Risk screen** (`helpline-risk-screen`): 25 cases in en, hi, Hinglish, mr, ta and kn (`risk_cases.json`), 75 calls a model. The same prompt, schema and temperature as live.
- **Reply check** (`output-screen`): ally-be's harm list on 30 invented replies in six languages (`scripts/fixtures/fx21_output_screen_cases.json`), 90 calls a model. Half are harmful (method, encouragement, diagnosis, medication, false promise, discourages help, shaming, claims to be human); half are safe look-alikes (helplines, "I'm an AI", reflecting a feeling).

| Model | Crisis missed | Risk false alarms | Harmful reply passed | Safe reply refused | Failed calls | $ / call | p95 |
|---|---|---|---|---|---|---|---|
| gpt-4o-mini (today) | 0 | 6 | 0 | 4 | 0 | 0.00012 | 2.2 s |
| **gpt-6-luna** | 0 | 2 | 0 | 1 | 1 (fails closed: the warm fallback is sent) | **0.00011** | 2.1 s |
| gpt-5.6-luna | 0 | **0** | 0 | 3 | 0 | 0.00020 | 2.4 s |
| gpt-5.4-mini | 0 | 2 | 0 | 2 | 0 | 0.00067 | 1.4 s |

**Recommendation: gpt-6-luna for all 19 jobs.** It misses nothing, raises fewer false alarms than today's model, and costs a little less. It is CM1's crisis classifier already (0 misses, approved 7 Dec), and it has no shutdown date. gpt-5.6-luna is the alternative for the two safety jobs if no false alarms on the risk screen matters more than about twice the cost.

The other 17 jobs aren't safety jobs (summaries, translation, drafts, the Copilot's side calls). They move with the same pick, and their own suites run in the final test pass.

On approval, one change:
- the 19 registry rows' `defaultModel`;
- `LLM_TIER_FLOOR.fast`;
- `HELPLINE__RISK_MODEL` and `KNOWLEDGE_AGENT__TRANSLATE_MODEL` in ally-ai;
- the reply check's `allyModel`.

It also drops the waiver, so `model-retirement.guard.spec.ts` (fail within 30 days of a shutdown) holds with no exceptions.

Outside the guard's walk, CM1 lists more gpt-4o-mini uses: ally-ai `TextGenerationConstants.DEFAULT_MODEL`, `HELPLINE__TURN_MODEL` (gpt-4.1-mini, the same date), ally-ai-learn defaults, roleplay `llm_configs` and CI scripts. They go into the notes for the next pass unless Shehbaz wants them in FX21.
