# CM1 — every use of a model that shuts down (inventory, 7 Dec 2026)

Worktree: `ally-platform-cm1` (master, 7 Dec 2026). Scope: ally-ai, ally-be, ally-ai-learn, ally-web, plus root CI and scripts where they call these models. `*.md` excluded. Line numbers checked against the files.

How a model is chosen. ally-be: explicit request, then prompt row (`prompts.model`), then tier env (`LLM_FAST_MODEL` / `LLM_REASONING_MODEL`), then the compiled-in `LLM_TIER_FLOOR`. Roleplay: simulation or prompt row, then `languages.llmConfigId` → `llm_configs`, then the code default. ally-ai: prompt row, then the settings / constant below.

**Defaults only bite if production sets nothing.** Production env values sit in the infra Ansible vault, which is encrypted. A plain grep of `infra/` finds no `LLM_FAST_MODEL`, `LLM_REASONING_MODEL`, `KNOWLEDGE_AGENT__*`, `HELPLINE__*` or model ids, so assume production runs on these defaults until the vault says otherwise. Production DB rows (`prompts.model`, `llm_configs`, `languages.llmProviderConfig`, `lab_skills.model`, guide and debrief release `modelRouting`) can also name these models and must be queried (see A2 and B2).

---

# A. Shuts down 14 Jan 2027: gpt-4o, gpt-4o-mini, gpt-4.1, gpt-4.1-mini (+ dated snapshots)

## A1. Live code defaults

| file:line | model | what it is | runtime effect |
|---|---|---|---|
| ally-ai/app/core/constants.py:36 | gpt-4o-mini-2024-07-18 | `TextGenerationConstants.DEFAULT_MODEL`, the singleton chat client built at startup (app/utils/startup.py:18) | **No env override.** Serves every ally-ai text generation without a prompt-row model: session summary + condense, scribe notes (4 steps), helpline final and rolling summaries, nudges, scenario evaluation, counselor analysis, content enhance, user identification, tag positivity, diarization (18 registry rows). Only a per-prompt `prompts.model` row or a code change moves it. |
| ally-ai-learn/app/core/constants.py:97 | gpt-4o-mini | `DEFAULT_LLM_CONFIG`, used by app/llms/factory.py:80-104 and app/llms/openai.py:132 | Roleplay actor (agent turn) and any LLM client built with no or partial config. Applies when the language has no `llmConfigId` / `llmProviderConfig` and no prompt row names a model. No env override. |
| ally-be/src/learn/constants/scenario-session.constants.ts:80 | gpt-4o-mini | `STT_LLM_PROVIDER_CONFIG.llm`, platform default passed by scenario-shared.service.ts:950 | The roleplay session LLM config ally-be sends to ally-ai-learn when the language has no registry or legacy LLM config. No env override. |
| ally-ai-learn/app/core/constants.py:103 | gpt-4o-mini | `DEFAULT_BRANCHING_LLM_CONFIG` (worker.py:531) | Branching instructions + branching chat summary in every voice session. No env override. |
| ally-ai-learn/app/core/scenario/base.py:684 | gpt-4o-mini | hard-coded guardrail model when no Ollama is set | Authored guardrail detection in every voice session. No env override. |
| ally-ai-learn/app/core/scenario/base.py:756 | gpt-4o-mini | hard-coded default coherence guardrail model | Default coherence guard ("please repeat") on every voice session. No env override. |
| ally-ai-learn/app/core/events/event_types/guardrail/guardrail_event.py:69, :123 | gpt-4o-mini | `GuardrailEvent.model` field + `create()` default | Guardrail event classification (prompt row may override). |
| ally-ai-learn/app/core/events/event_types/binary_classifier/binary_classifier_event.py:30, :51 | gpt-4o-mini | `BinaryClassifierEvent.model` + `create()` default; factory.py:272 passes none | Binary-classifier event detection in voice sessions (prompt row may override). |
| ally-ai-learn/app/core/events/event_types/helper_paraphrased/helper_paraphrased_event.py:42, :56 | gpt-4o-mini | `HelperParaphrasedEvent.model` + `create()` default; factory.py:341 passes none | Paraphrase / utterance-length event detection. |
| ally-ai-learn/app/core/scenario/simulation_instructions.py:89 | gpt-4o-mini | `model` Field default, used at :168 and :181 | Behaviour classification (state-matched instructions) in sessions. |
| ally-ai-learn/app/core/scenario_report/evaluator.py:39 | gpt-4o-mini | `_EVALUATOR_MODEL`, used at :60 unless the judge prompt row names a model | Scenario report evaluator and actor evaluator (scenario_session_evaluation/evaluator.py:165 reuses it). Post-session reports. No env. |
| ally-ai-learn/app/core/config.py:1300 (+ worker.py:3819 getattr fallback) | gpt-4o-mini | `INTERIM_REPLY_MODEL` | Interim reply ("Mm.") on the voice path. Setup failure disables it ("must never break a session"), so it degrades instead of failing. |
| ally-ai-learn/app/core/config.py:1115 | gpt-4o-mini | `SUPERVISOR_NOTES_MODEL` (worker.py:2424, :2469) | Live supervisor note, once per learner turn. |
| ally-ai-learn/app/v2v_tester/tester_bot.py:216 | gpt-4o-mini | `_TESTER_MODEL` (used :641, :829, :853) | V2V tester bot replies + role-fidelity judge (internal QA tool, admin-triggered). No env. |
| ally-ai/app/core/config.py:108 | gpt-4o-mini | `KNOWLEDGE_AGENT__CRISIS_MODEL` (knowledge_agent/agent.py:317, :401) | **Safety:** crisis classifier + crisis subject run on every WhatsApp/chatbot question, alongside the answer. |
| ally-ai/app/core/config.py:103 | gpt-4o-mini | `KNOWLEDGE_AGENT__TRANSLATE_MODEL` (agent.py:236) | Query translation before retrieval for the WhatsApp/chatbot knowledge answers. |
| ally-ai/app/core/config.py:230 | gpt-4o-mini | `HELPLINE__RISK_MODEL` (helpline/service.py:232) | **Safety:** helpline risk screen on every talker message. |
| ally-ai/app/core/config.py:238 | gpt-4.1-mini | `HELPLINE__TURN_MODEL` (helpline/service.py:341) | Helpline copilot suggested reply each turn. |
| ally-be/src/llm/constants/llm-tier.constants.ts:46 | gpt-4o-mini | `LLM_TIER_FLOOR[FAST]`, read by config.service.ts:857-865 | `LLM_FAST_MODEL`. Every FAST-tier task without a prompt-row model, 35 registry rows: context library (critic, adjudicate, consolidate, enrich, rerank, citation check, query plan, gap label, agent curate), handbook distil / outline / change grade, knowledge book chaptering, conflict judge and personal-data scan, course copilot journal / meta / researcher / summary / image prompt, agent-builder revise plan, assistant copilot researcher / summary / catch-up, builder discovery plan / rule draft / rule match, strategy-agent interpreter / target sorter, image-studio compose, mobile release "what's new", WhatsApp campaign draft. Also strategy-llm.service.ts:226 and pm-agent-llm.service.ts:162 ("cheap" passes). |
| ally-be/src/config/config.service.ts:1381 (+ env.validation.ts:162 Joi default) | gpt-4o-mini | `AI_CHAT_OPENAI_MODEL` → `aiChat.model` | AI coaching chat (`coaching-chat`) and debrief chat summary. |
| ally-be/src/config/config.service.ts:1364 | gpt-4o-mini | `IMAGE_STUDIO_JUDGE_MODEL` → `imageStudio.judgeModel` (also set in .env.example:288) | Image Studio judge, on by default (`IMAGE_STUDIO_JUDGE_ENABLED`). |
| ally-be/src/foundational-skills/constants/feedback-skill-mapper.constants.ts:32 | gpt-4o-mini | `FEEDBACK_SKILL_MAPPER_MODEL`, explicit `model` at feedback-skill-mapper.service.ts:51 | Pinned (beats tier and prompt). Maps debrief improvements to skills; changing it needs a `FEEDBACK_SKILL_MAPPER_VERSION` bump. No env. |
| ally-be/src/config/config.service.ts:823 (+ env.validation.ts:158) | gpt-4o-mini | `OPENAI_TRANSLATION_MODEL` | DB translations only when `TRANSLATION_PROVIDER=openai` (default is gemini, config.service.ts:1407-1417). Dormant unless that is set. |
| ally-web/apps/ally-admin-dashboard/src/constants/models.ts:51 | gpt-4o | `DEFAULT_AUTOFILL_MODEL` | Admin dashboard **sends this model explicitly** (beats tier) from EnhanceButton.tsx:54, AutoEvalDrawer.tsx:40/45, SkillsTab.tsx:27 (AI Lab skill default), and is the AutofillModelSelect.tsx:25 fallback. Enhance-field and AI Lab runs fail unless the admin picks another model. |
| ally-web/scripts/i18n-sync.mjs:12 | gpt-4o-mini | `OPENAI_MODEL` for translating helpline i18n strings | **CI deploy gate:** runs in `.github/workflows/deploy-ally-helpline-dashboard-cdn.yml` (job `i18n-sync`, needed by every deploy job) and `production-release-frontends.yaml:214-225`. Exits 1 on an API error, which blocks helpline dashboard deploys. |
| scripts/prompts/check-structured-defaults.mjs:22 (root) | gpt-4o-mini | `PROMPT_CHECK_MODEL` default | CI check in `.github/workflows/prompt-rules.yml:79` (only when `OPENAI_API_KEY` is set). PR check goes red. |
| ally-be/src/context-library/service/context-upload.service.ts:161 | gpt-4o-mini | model name in `estimateCost()` | Cost estimate only, no API call. A wrong price is the only effect. |

Dead or unused (no runtime effect, but stale): ally-ai-learn/app/core/config.py:69 `OPENAI_MODEL` (never read); ally-ai-learn/app/core/config.py:642 `PREDICTIVE_FILLER_MODEL` (never read; filler uses the scenario's client, worker.py:3843); ally-be/src/learn/constants/scenario-session.constants.ts:108, :117, :126, :207, :216 `LANGUAGE_LLM_PROVIDER_CONFIG` (exported, no importer).

## A2. Data that ships to a database

| file:line | model | what it is | runtime effect |
|---|---|---|---|
| ally-be/src/database/migrations/1768392581395-AddLlmAndSttProviderConfigToLanguages.ts:16, :17, :18, :48 | gpt-4o-mini | writes `languages.llmProviderConfig` for en-IN, hi-IN, ml-IN, en-GLOBAL | Ran long ago (Jan 2026 timestamp). Became the source of `llm_configs` rows (1875000000001 links by provider+config). Do not edit; fix with a new migration or the admin LLM-config screen. |
| ally-be/src/database/migrations/1776236000000-addEnUsLanguageAndSplitEnGB.ts:7 | gpt-4o-mini | en-US / en-GB language rows with an openai/gpt-4o-mini config | Already ran. Same fix route. |
| ally-be/src/database/migrations/1875000000001-CreateLlmConfigsRegistry.ts:105 | gpt-4o-mini | inserts `llm_configs` row "OpenAI — gpt-4o-mini" if the table is empty; :95-99 links `languages.llmConfigId` to configs derived from the legacy column | Already ran. **Most likely what production roleplay actually uses** (language default beats the code default). Check `SELECT * FROM llm_configs` and `languages."llmConfigId"` in prod. Needs a new data migration or an admin edit. |
| ally-be/src/database/migrations/1880000000000-CreateLlmModelsCatalog.ts:49, :50, :51, :52 | gpt-4.1, gpt-4.1-mini, gpt-4o, gpt-4o-mini | seeds the `llm_models` catalogue (runtime pickers, Model catalogue page) | Already ran. Rows stay offered in admin pickers until a new migration (or the catalogue page) disables them. |
| ally-be/src/database/migrations/1985400000000-CreateBillingCosts.ts:84, :97, :110, :123 | gpt-4.1, gpt-4.1-mini, gpt-4o, gpt-4o-mini | seeds `billing_models` + prices (CR1, merged ~19 Nov 2026) | Pricing only. Keep rows for historical usage. Already ran on any env that deployed CR1. |
| ally-be/src/database/migrations/1860000000000-FixTeluguLlmProviderConfig.ts:8 | gpt-4o-mini | comment only | none |
| ally-be/src/database/migrations/1818000000000-AddModelAndTemperatureToPrompts.ts:5 | gpt-4o | comment (example) | none |

Prod DB rows to query (not in repo): `prompts.model` IN the four ids (admins set these through Skills Store; they beat every code default); `llm_configs.config->>'model'`; `languages."llmProviderConfig"`; `lab_skills.model`; `scenario`/simulation per-language LLM picks; debrief and guide `agent_releases` modelRouting (debrief tests use `backupModel: 'gpt-4.1'` as fixtures, e.g. debrief-agents-config.spec.ts:48, which suggests real releases may carry it). No ally-be seeder (src/database/seeds) names any of these models.

## A3. Price lists / catalogue

| file:line | model | what it is | runtime effect |
|---|---|---|---|
| ally-be/src/analytics/constants/llm-pricing.constants.ts:105, :110, :115, :120 | gpt-4.1, gpt-4.1-mini, gpt-4o, gpt-4o-mini | `MODEL_PRICING` entries (exact keys, :101 note; prefix match handles dated ids, :192) | Analytics cost. Keep for historical rows. |
| ally-be/src/lab/constants/lab-pricing.constants.ts:20, :21 | gpt-4o, gpt-4o-mini | AI Lab price table | AI Lab run cost. |
| ally-be/src/llm/constants/llm-model-registry.constants.ts:126, :127, :128, :129 | gpt-4.1, gpt-4.1-mini, gpt-4o, gpt-4o-mini | universal LLM registry in code; GET /v1/learn/models feeds admin autofill/enhance pickers | Offered in admin pickers. Remove or flag after migration. |
| ally-be/src/knowledge-base/book/book-migration-plan.ts:76, :77 | gpt-4o-mini | `SIZING_ASSUMPTIONS.chapteringModel / namesScanModel` priced via MODEL_PRICING (:184-185) | Cost sizing only. |
| ally-be/src/handbook/service/handbook-run.service.ts:116 (reads registry row `handbook-change-grade` → gpt-4o-mini) | gpt-4o-mini | `modelFor()` for the cost preview (`cheapModel`, :236) | Preview cost estimate only. |
| ally-web/apps/ally-admin-dashboard/src/constants/models.ts:10, :12-13, :17, :19-20 | gpt-4.1, gpt-4.1-mini, gpt-4o, gpt-4o-mini | `FALLBACK_AUTOFILL_MODEL_OPTIONS` (used when the API list fails) | Fallback picker list. |
| ally-be/src/llm/constants/ai-task-registry.constants.ts (many, see appendix) | all four | registry `defaultModel` per task, shown on the admin AI Tasks screen (ai-task.service.ts:86-87) | Display / documentation mirror. Not sent to the API, except handbook-run.service.ts:116 (cost preview). |

## A4. UI option lists

| file:line | model | what it is | runtime effect |
|---|---|---|---|
| ally-web/apps/ally-admin-dashboard/src/constants/models.ts:71, :72, :73, :74 | gpt-4.1, gpt-4.1-mini, gpt-4o, gpt-4o-mini | `PROMPT_LLM_MODEL_OPTIONS`, the per-prompt model override dropdown (Prompt Management) | **Only OpenAI choices offered there**: an admin can't pick a surviving OpenAI model from this list (gpt-5 is excluded for temperature). Needs new entries. |
| ally-web/apps/ally-admin-dashboard/src/constants/models.ts:10-20 | all four | autofill fallback options (see A3) | picker |
| ally-web/apps/ally-admin-dashboard/src/constants/providerConfigSchemas.ts:67 | gpt-4o-mini | placeholder for the LLM config model field | hint text |
| ally-web/apps/ally-admin-dashboard/src/pages/Billing/Models/ModelPanels.tsx:104 | gpt-4.1-mini | input placeholder | hint text |
| ally-web/apps/ally-admin-dashboard/src/pages/Billing/copy.ts:50 | gpt-4.1-mini | help text example | hint text |
| DB `llm_models` (A2) + llm-model-registry.constants.ts (A3) | all four | feed the admin pickers | offered until disabled |

## A5. Evals, graders, judges, scripts (offline)

| file:line | model | what it is | runtime effect |
|---|---|---|---|
| ally-ai-learn/scripts/stage_director_judge.py:29 | gpt-4o-2024-08-06 | `JUDGE_MODEL` | offline stage-director judge |
| ally-ai-learn/scripts/stage_director_harness.py:289 | gpt-4o-mini | `--model` default | offline harness |
| ally-ai-learn/scripts/load-test-agent.py:518 (doc :8) | gpt-4o-mini | `--llm-model` default | load test |
| ally-ai-learn/scripts/generate_language_samples.py:230 | gpt-4o / gpt-4o-mini | help text only | none |
| ally-ai-learn/scenario_sample.py:315, :583, :638, :693, :754, :989 | gpt-4o-mini | sample scenario payloads | local dev only |
| ally-ai-learn/tests/unit/guardrail/manual_coherence_recall_check.py:117, :119 (doc :10) | gpt-4o-mini | manual script, real calls (not collected by pytest) | manual |
| ally-ai-learn/tests/unit/guardrail/manual_guardrail_local.py:28 | gpt-4o-mini | manual script | manual |
| ally-be/scripts/course-pilot-evals/answer-key-eval.mjs:131 (doc :8, :128) | gpt-4o | independent judge | offline eval |
| ally-be/scripts/course-pilot-evals/judge.mjs:48 (comment :34) | gpt-4o | judge | offline eval |
| ally-be/scripts/course-pilot-evals/character-run.mjs:173 (doc :5) | gpt-4o-mini | simulated admin | offline eval |
| ally-be/scripts/course-pilot-evals/roleplay-run.mjs:149 (doc :5) | gpt-4o-mini | simulated trainer | offline eval |
| ally-be/scripts/course-pilot-evals/run.mjs:207 (comment :9) | gpt-4o-mini | simulated trainer | offline eval |
| ally-be/scripts/verify-agent-llm-providers.ts:178 | gpt-4.1 | `VERIFY_OPENAI_MODEL` default | provider smoke check |
| ally-be/scripts/validate-weak-metrics.ts:101, :563, :598, :624, :646, :725 | gpt-4o-mini | fake rows written into a local DB for validation | label data only, no call |
| ally-be/scripts/seed-weak-metrics-demo.ts:29 | gpt-4.1-mini / gpt-4o-mini | demo seed labels | label data only |
| (outside the four repos) docs/scribe-v2/scripts/run_eval.py:46, :47; live_harness_smoke.py:43; plans/assistant-book/spikes/chaptering/chapter_prototype.py:33 | gpt-4o-mini-2024-07-18, gpt-4o, gpt-4o-mini | spikes / eval scripts | offline |
| (CI) ally-web/scripts/i18n-sync.mjs:12 and scripts/prompts/check-structured-defaults.mjs:22 | gpt-4o-mini | listed in A1: they gate CI/deploys | CI |

## A6. Comments / docstrings / examples only (no runtime effect)

ally-ai: app/core/config.py:235 (comment); app/core/helpline/prompt.py:54, :69; app/core/helpline/service.py:68.
ally-ai-learn: app/core/graph/knowledge_retrieval.py:242; app/core/livekit/reply_shaping.py:130; app/core/scenario_report/evaluator.py:30, :36; app/core/working_memory/proposal.py:119; app/llms/factory.py:62, :64, :158; app/llms/openai.py:24, :115; app/v2v_tester/router.py:31; app/v2v_tester/tester_bot.py:7; app/core/events/event_types/helper_paraphrased/helper_paraphrased_event.py:67.
ally-be: analytics/constants/llm-pricing.constants.ts:101, :192; analytics/dto/glossary-effect-analytics.dto.ts:46 (Swagger example); analytics/entity/llm-usage.entity.ts:64; analytics/repository/weak-metrics-analytics.repository.ts:1288; analytics/service/judge-backlog-drain.service.ts:51; billing/service/usage-event.service.ts:333, :335; chat/dto/transcript.dto.ts:104 (example); chat/entity/chat-summary-attempt.entity.ts:96; chatbot/dto/chatbot.dto.ts:79 (example); lab/entity/lab-skill.entity.ts:28; learn/constants/provider-config-schemas.constants.ts:12; learn/constants/scenario-session.constants.ts:88; learn/dto/create-scenario-voices.dto.ts:16 (Swagger example); learn/dto/enhance-scenario-field.dto.ts:77; learn/entity/llm-configs.entity.ts:18; learn/util/scenario.util.ts:397; llm-preview/llm-preview.service.ts:210; llm-preview/providers/llm-provider.interface.ts:19; llm-preview/providers/provider-error.util.ts:5; llm/constants/llm-model-registry.constants.ts:31; llm/constants/ai-task-registry.constants.ts:392 (detail text); llm/entity/llm-models.entity.ts:10, :30; llm/service/llm-target-resolver.service.ts:84; prompt/dto/create-prompt.dto.ts:49; prompt/dto/update-prompt.dto.ts:102; prompt/entity/prompt.entity.ts:165.
ally-web: apps/ally-admin-dashboard/src/pages/AiTasks/aiTaskRows.ts:33; src/types/createSimulation.ts:927.
Name-matching logic (no model sent): ally-be/src/assistant-copilot/config/config-fields.ts:372, a regex that flags "expensive" models (`gpt-4o(?!-mini)`) for cost notes.

## A7. Tests / fixtures

Hit lines (files): ally-be 193, ally-ai-learn 85, ally-ai 42, ally-web 39 (103 files in total; e2e fixtures included, manual_* scripts excluded). Most stub `llmTiers` or pass the model in, so they won't fail when a default changes.

Tests that assert a DEFAULT and will fail when it changes:

| file:line | asserting line |
|---|---|
| ally-ai/tests/core/helpline/test_service.py:395 | `assert kwargs["model"] == settings.HELPLINE.RISK_MODEL == "gpt-4o-mini"` |
| ally-ai/tests/core/helpline/test_service.py:704 | `assert kwargs["model"] == settings.HELPLINE.TURN_MODEL == "gpt-4.1-mini"` |
| ally-ai-learn/tests/unit/events/test_binary_classifier.py:471 | `test_default_model_is_gpt_4o_mini`: `assert event.model == "gpt-4o-mini"` |
| ally-ai-learn/tests/unit/events/test_helper_paraphrased_event.py:279 | `test_default_model_is_gpt_4o_mini`: `assert event.model == "gpt-4o-mini"` |
| ally-be/src/config/test/config.service.spec.ts:94-96 | `falls back to OPENAI_TRANSLATION_MODEL…`: `.toBe('gpt-4o-mini')` |

Likely default-dependent (they record the model the code chose without passing one; confirm by running after the change): ally-ai-learn/tests/unit/scenario_report/test_evaluator.py:511 (`_EVALUATOR_MODEL`); scenario_session_evaluation/test_actor_evaluator.py:175; scenario_report/test_service.py:1071; test_v2v_tester_usage.py:59, :111 (`_TESTER_MODEL`); test_branching_usage.py:53 (`DEFAULT_BRANCHING_LLM_CONFIG`); ally-ai/tests/api/v1/endpoints/test_helpline.py:242 (risk endpoint default). The ally-web test LinguisticStyleSamples.test.tsx:87 mocks `DEFAULT_AUTOFILL_MODEL` (won't break).

## A8. Not retiring per brief, verify

No production use of gpt-4o-transcribe, gpt-4o-mini-transcribe, gpt-4o-mini-tts, gpt-4o-realtime*, gpt-4o-audio*, gpt-4o-search* or gpt-4.1-nano in the four repos. The only hits are test fixtures that check those ids are **not** priced as their base model: ally-be/src/billing/service/test/price-matching.spec.ts:14 (`gpt-4.1-nano`), :15 (`gpt-4o-mini-tts`). Transcription uses whisper-1 (`OPENAI_TRANSCRIPTION_MODEL`, config.service.ts:833), Sarvam, Google and Gemini.

## A. Top 10 live defaults by blast radius (14 Jan)

1. **ally-ai `TextGenerationConstants.DEFAULT_MODEL` gpt-4o-mini-2024-07-18** (ally-ai/app/core/constants.py:36). No env lever. Counsellor-facing: every session summary, scribe note, helpline summary, nudge, scenario evaluation, diarization (18 tasks). Fix: code change (ideally make it a setting), or a prompt row per prompt.
2. **Roleplay main LLM chain**: `llm_configs` / `languages` rows (migration 1875000000001:105, 1768392581395) → ally-be `STT_LLM_PROVIDER_CONFIG.llm` (scenario-session.constants.ts:80) → ally-ai-learn `DEFAULT_LLM_CONFIG` (constants.py:97). Every voice and text simulation. Fix: DB edit or migration first, then both code defaults.
3. **ally-ai-learn in-session detectors**: guardrails (base.py:684, :756; guardrail_event.py:69), binary classifier (:30), helper paraphrased (:42), behaviour classification (simulation_instructions.py:89), branching (`DEFAULT_BRANCHING_LLM_CONFIG`, constants.py:103). Several LLM calls per turn on every session, no env lever.
4. **ally-be `LLM_TIER_FLOOR.FAST`** (llm-tier.constants.ts:46; `LLM_FAST_MODEL`). 35 tasks: context library, handbook, course/assistant copilot helpers, builder rules, strategy agent, image studio compose, WhatsApp campaign draft. One env var fixes it.
5. **`KNOWLEDGE_AGENT__CRISIS_MODEL` / `__TRANSLATE_MODEL`** (ally-ai config.py:108, :103). Crisis check and translation on every WhatsApp/chatbot message. A safety path.
6. **`HELPLINE__RISK_MODEL` gpt-4o-mini / `HELPLINE__TURN_MODEL` gpt-4.1-mini** (ally-ai config.py:230, :238). Helpline risk screen on every talker message, plus the copilot turn.
7. **ally-ai-learn report/actor evaluator `_EVALUATOR_MODEL`** (evaluator.py:39). Every post-session scenario report. No env.
8. **ally-web `DEFAULT_AUTOFILL_MODEL` gpt-4o** (models.ts:51) + `PROMPT_LLM_MODEL_OPTIONS` (:71-74). The admin Enhance button and AI Lab send gpt-4o explicitly, and the prompt override dropdown offers only retiring OpenAI models.
9. **CI/deploy**: ally-web/scripts/i18n-sync.mjs:12 (blocks helpline dashboard deploys and frontend prod releases) and scripts/prompts/check-structured-defaults.mjs:22 (prompt-rules PR check).
10. **ally-be `AI_CHAT_OPENAI_MODEL`** (config.service.ts:1381) for coaching chat + debrief chat summary; `SUPERVISOR_NOTES_MODEL` / `INTERIM_REPLY_MODEL` (ally-ai-learn config.py:1115, :1300) per voice turn; `IMAGE_STUDIO_JUDGE_MODEL` (config.service.ts:1364); `FEEDBACK_SKILL_MAPPER_MODEL` (pinned, needs a version bump).

---

# B. Shuts down 11 Dec 2026: gpt-5, gpt-5-mini, gpt-5-nano, gpt-5-pro, o3 (+ dated snapshots)

Grep: `gpt-5(-mini|-nano|-pro)?(-2025-\d\d-\d\d)?\b` (not followed by `.digit` / `-digit`) and `\bo3\b`. Distinct ids in the four repos: gpt-5-mini (241 lines), gpt-5 (122), "gpt-5-family" in prose (5), gpt-5-nano (2, comment and test only), o3 (25, but **no o3 model use anywhere**: all hits are prefix logic or `o3` variable ids in tests). No gpt-5-pro and no dated gpt-5 snapshots. gpt-5-codex (2, an ally-web Bug Hunter label test) is excluded.

**This is 4 days away (today is 7 Dec).**

## B1. Live code defaults

| file:line | model | what it is | runtime effect |
|---|---|---|---|
| ally-be/src/llm/constants/llm-tier.constants.ts:47 | gpt-5-mini | `LLM_TIER_FLOOR[REASONING]` → config.service.ts:857-865 | `LLM_REASONING_MODEL`. Every REASONING-tier task without a prompt row, 60 registry rows: autofill / enhance / agent / event field (all admin "Autofill"), track quiz grading, track memory fold, stage-director memory mapping, voice-note extract (scribe dictation), course copilot blueprint / article / quiz / annotation / scenario quiz / critic / analyst / answer-key / review / landing page / ally notes / roleplay brief and fit check, handbook order / write / revise / restructure, builder PRD review / recheck / eval / correction / session-ask / work-ask, strategy agent researcher / writer / critic / questions / drift / themes / target focus, PM agent critic and lessons, product manual chat and agent, roadmap AI, product planning, idea title, product-updates consolidate, AI Lab run, skill experiment judge / designer / challenger, foundational-skills judges, helpline QA judge, context library overview / extract, UX signals. Also lab-run.service.ts:147. |
| ally-be/src/config/config.service.ts:1201 (`COURSE_COPILOT_MODEL`), :1270 (`CHARACTER_INTERVIEW_MODEL`), :1184 (`ASSISTANT_COPILOT_MODEL` → courseCopilot.model) | gpt-5-mini via REASONING tier | config defaults that inherit the tier | Course copilot interview, character interview (roleplay builder), assistant copilot turn + interview turn. Fixed by the same `LLM_REASONING_MODEL` env, unless their own env var or prompt row is set. |
| ally-ai/app/core/config.py:95 | gpt-5-mini | `KNOWLEDGE_AGENT__DEFAULT_MODEL` (dispatch.py:353, `_resolve_model`) | Default for **every ally-ai `dispatch` call with no model**: WhatsApp / chatbot knowledge answer + agent step (Agents v2 runtime), chatbot memory check, safety-rule judge + apply-safety judge, conversation summary, onboarding builder (step, extract facts, classify, gaps, setup answers, rows, purposes, draft, change), owner-instructions check, safety-pack release suite, checkup judge + questions. **Live end-user chatbots go silent.** |
| ally-ai/app/core/config.py:99 | gpt-5-mini | `KNOWLEDGE_AGENT__FALLBACK_MODEL` (dispatch.py:359) | OpenAI model used when a call falls back to OpenAI from another provider (e.g. an Anthropic or Gemini key is missing). The fallback breaks too. |
| ally-ai/app/core/config.py:314 | gpt-5-mini | `DEBRIEF_LANGUAGE_JUDGE__MODEL` | Debrief language judge. Pinned, never falls back (test_debrief_language_judge.py:142-145). |
| ally-be/src/guide/release/guide-release.bundle.ts:429, :430 (used :489-524) | gpt-5, gpt-5-mini | `GUIDE_DEFAULT_BUNDLE` model routes: orchestrator, tutor, outreach, assessor, coach, memory curator, evaluator critic, red team, curator (gpt-5); sentinel, summariser, degraded/lite tiers (gpt-5-mini) | Ally Guide, every role. The bundle is **seeded into a release row at boot** (guide-bootstrap.service.ts:33, `syncSeed`), so changing code makes a new seed release. The live release in the DB must be checked or republished too (see B2). |
| ally-be/src/config/config.service.ts:924 | gpt-5 | `ROADMAP_COPILOT_MODEL` | Roadmap opportunity copilot, the interview that files every opportunity. Falls back to `ROADMAP_COPILOT_FALLBACK_MODEL` (gemini-2.5-pro) only when the provider has **no key**, not when the model is retired. |
| ally-be/src/foundational-skills/constants/helping-skills-rubric.constants.ts:44 | gpt-5-mini | `FHS_JUDGE_MODEL`, explicit `model` at foundational-skills-judge.service.ts:210 | Foundational helping-skills judge. Pinned: beats tier and prompt. No env. |
| ally-be/src/prompt/contracts/prompt-contracts.ts:1091 | gpt-5 | `defaultModel` of the "Product updates — consolidate merges" contract | Written into the `prompts` row on sync (prompts-sync.service.ts:120-121 → prompt.service.ts:664-678), where it beats the REASONING tier. Public changelog generation. See B2. |
| ally-be/src/handbook/service/handbook-run.service.ts:116 | gpt-5-mini (+ registry row `handbook-chapter-write`) | `modelFor()` fallback | Handbook cost preview `writeModel` only (no call). |
| ally-be/src/config/config.service.ts:827 (+ .env.example:208) | gpt-5-mini | `OPENAI_AUTOFILL_MODEL` → `openai.autofillModel` | **Unused getter**: no reader in src. Stale. |

Prefix logic that keeps working when ids change to gpt-5.x (no action needed, but review): ally-be/src/common/util/llm-model.util.ts:18, :118, :134, :136; ally-ai/app/core/llm/dispatch.py:240, :863; ally-ai/app/core/text_generations/openai_text_generation_client.py:25, :83; ally-ai-learn/app/llms/factory.py:28, :45 (`startsWith('gpt-5')` / `o3` covers gpt-5.1/5.4 as reasoning models). ally-be/src/assistant-copilot/config/config-fields.ts:372 (`gpt-5(?!-mini|-nano)` regex flags "expensive" models): `gpt-5.4` also matches as expensive, which may or may not be intended.

## B2. Data that ships to a database

| file:line | model | what it is | runtime effect |
|---|---|---|---|
| ally-be/src/database/migrations/1880000000000-CreateLlmModelsCatalog.ts:53, :54 | gpt-5, gpt-5-mini | `llm_models` catalogue seed (`supportsTemperature=false`) | Already ran. Offered in pickers until disabled by a new migration or the catalogue page. |
| ally-be/src/database/migrations/1985400000000-CreateBillingCosts.ts:58, :71 | gpt-5-mini, gpt-5 | `billing_models` + prices | Already ran where CR1 deployed. Pricing only; keep for history. |
| ally-be/src/prompt/contracts/prompt-contracts.ts:1091 | gpt-5 | contract `defaultModel` synced into a `prompts` row | Prompt sync writes provider/model on new rows (prompt.service.ts:664-678; prompt.service.spec.ts:583-590 "starts a new row on the default model"). The existing prod row keeps gpt-5 until edited in Skills Store or re-synced. |
| ally-be/src/guide/release/guide-release.bundle.ts:429-430 | gpt-5, gpt-5-mini | seed release bundle written to the guide release table at boot | The current GA guide release in the DB carries these routes. A code change creates a new seed release, but promoting it (or editing routing) is needed. |

Prod DB to query: `prompts.model` IN ('gpt-5','gpt-5-mini','gpt-5-nano','gpt-5-pro','o3'). Code comments say prod rows exist: product-roadmap.constants.ts:303 ("a gpt-5-mini model pin"), ai-task.service.spec.ts:278. Also `lab_skills.model`, `llm_configs`, debrief and guide release `modelRouting`, and the chatbot / assistant agent config rows in ally-be that ally-ai receives as `model`.

## B3. Price lists / catalogue

| file:line | model | what it is | runtime effect |
|---|---|---|---|
| ally-be/src/analytics/constants/llm-pricing.constants.ts:91, :96 | gpt-5, gpt-5-mini | `MODEL_PRICING` | analytics cost (keep) |
| ally-be/src/lab/constants/lab-pricing.constants.ts:22 | gpt-5 | AI Lab price | cost |
| ally-be/src/llm/constants/llm-model-registry.constants.ts:132, :133 (comment :130) | gpt-5, gpt-5-mini | universal LLM registry; GET /v1/learn/models feeds admin pickers | offered in pickers |
| ally-ai/scripts/debrief_language_perturbations.py:183, :184 | gpt-5, gpt-5-mini | script price table | offline |
| ally-web/apps/ally-admin-dashboard/src/constants/models.ts:24, :26-27 | gpt-5, gpt-5-mini | `FALLBACK_AUTOFILL_MODEL_OPTIONS` | fallback picker |
| ally-be/src/llm/constants/ai-task-registry.constants.ts (see appendix) | gpt-5, gpt-5-mini | registry `defaultModel` mirror (AI Tasks screen) | display only (handbook cost preview reads it) |

## B4. UI option lists

| file:line | model | what it is | runtime effect |
|---|---|---|---|
| ally-web/apps/ally-admin-dashboard/src/constants/models.ts:24, :26-27 | gpt-5, gpt-5-mini | autofill / enhance / AI Lab fallback options | picker |
| ally-web/apps/ally-admin-dashboard/src/pages/LlmModelCatalog/LlmModelCatalogPanel.tsx:179 | gpt-5-mini | input placeholder | hint |
| DB `llm_models` (B2) + llm-model-registry.constants.ts:132-133 | gpt-5, gpt-5-mini | live picker source | offered until disabled |

(`PROMPT_LLM_MODEL_OPTIONS` deliberately excludes gpt-5, models.ts:57.)

## B5. Evals, graders, judges, scripts

| file:line | model | what it is | runtime effect |
|---|---|---|---|
| ally-ai/scripts/agent_conversation_eval.py:803 | gpt-5-mini | `--judge-model` default | offline eval |
| ally-ai/scripts/debrief_language_perturbations.py:48, :892 (prices :183-184) | gpt-5, gpt-5-mini | perturbation gate for the debrief language judge (usage doc + model spec) | offline gate |
| (live judges are in B1: FHS_JUDGE_MODEL, DEBRIEF_LANGUAGE_JUDGE__MODEL, plus the REASONING-tier judges: skill-experiment judge, foundational-skills benchmark judge, helpline QA judge, builder eval judge, course-pilot answer-key check) | | | |

## B6. Comments / docstrings only

ally-ai: app/core/config.py:180, :232; app/core/llm/dispatch.py:1029; app/core/text_generations/openai_text_generation_client.py:79, :169; env_sample:77.
ally-ai-learn: app/llms/factory.py:36, :131.
ally-be: billing/service/usage-event.service.ts:336; builder/service/builder-prd-review.service.ts:35; chat/service/voice-note.service.ts:37, :39, :259, :437; common/util/llm-model.util.ts:112, :123; config/config.service.ts:270; database/migrations/1880000000000-CreateLlmModelsCatalog.ts:18; foundational-skills/constants/feedback-skill-mapper.constants.ts:29; guide/release/guide-release.bundle.ts:427; handbook/constants/handbook-generation.constants.ts:74; learn/service/scenario.service.ts:4632; llm-agent/provider/openai-agent.provider.ts:73; llm-agent/service/llm-completion.service.ts:55; llm-preview/llm-preview.service.ts:38; llm/dto/llm-model.dto.ts:20 (example); llm/entity/llm-models.entity.ts:42; llm/service/ai-task.service.ts:69; pm-agent/constants/pm-agent-pipeline.constants.ts:23, :40, :47, :62; pm-agent/gate/pm-gate.ts:95; pm-agent/lane/pm-candidate.ts:171, :221, :229, :240; pm-agent/lane/pm-lane-runner.ts:137; pm-agent/pipeline/pm-agent-llm.service.ts:52; pm-agent/pipeline/pm-run-pipeline.ts:372; product-opportunities/constants/product-roadmap.constants.ts:303; product-updates/service/product-updates-ai.service.ts:25; registry detail text ai-task-registry.constants.ts:2101, :2103, :2699.
ally-web: components/prompt-side-panel/PromptSidePanel.tsx:715, :1486; PromptTestRunner.tsx:12; constants/models.ts:57; types/courseCopilot.ts:339; types/createSimulation.ts:931; types/simulation.ts:878.

## B7. Tests / fixtures

Hit lines (files): ally-be 147, ally-ai 24, ally-web 21, ally-ai-learn 4 (82 files; about 15 ally-be lines are `o3` variable ids, not models). Most pass the model explicitly or stub `llmTiers: { reasoning: 'gpt-5-mini' }`.

Tests that assert a DEFAULT:

| file:line | asserting line |
|---|---|
| ally-ai/tests/core/test_debrief_language_judge.py:145 | `assert model == "gpt-5-mini" and len(r.findings) == 1` (pinned `DEBRIEF_LANGUAGE_JUDGE__MODEL`) |
| ally-be/src/foundational-skills/test/foundational-skills.service.spec.ts:73, :137, :138 | `expect(request.model).toBe(FHS_JUDGE_MODEL)` etc. References the constant, so it follows a change and won't fail. |
| ally-be/src/handbook/... | none assert the fallback |

Not default asserts (fixtures with stubs or explicit input): ai-task.service.spec.ts:176/197/206 (stubbed config), lab-run.service.spec.ts:180, llm-target-resolver.service.spec.ts:53, roadmap-copilot.service.spec.ts:385 (stubbed), prompt.service.spec.ts:590 (fixture contract).

## B. Live defaults ranked by blast radius (11 Dec)

1. **ally-ai `KNOWLEDGE_AGENT__DEFAULT_MODEL` + `__FALLBACK_MODEL` gpt-5-mini** (ally-ai/app/core/config.py:95, :99). Every live WhatsApp / web chatbot answer (Agents v2 runtime), safety judges, onboarding builder, checkups. End users get no answer. The fallback is the same retiring model.
2. **ally-be `LLM_TIER_FLOOR.REASONING` gpt-5-mini** (llm-tier.constants.ts:47; `LLM_REASONING_MODEL`). 60 tasks plus course copilot, character interview and assistant copilot (config.service.ts:1184, :1201, :1270): admin autofill, quiz grading, scribe voice notes, track memory, handbook, builder, strategy and PM agents, product manual. One env var fixes most of it.
3. **Ally Guide default bundle gpt-5 / gpt-5-mini** (guide-release.bundle.ts:429-430). Every guide role. Needs a code change **and** a new or promoted DB release.
4. **`FHS_JUDGE_MODEL` gpt-5-mini** (helping-skills-rubric.constants.ts:44). Pinned learner skill judging, no env.
5. **`ROADMAP_COPILOT_MODEL` gpt-5** (config.service.ts:924). Opportunity filing. The key-based fallback won't trigger on a retired model.
6. **Product-updates contract `defaultModel` gpt-5** (prompt-contracts.ts:1091) and its prod `prompts` row. Public changelog.
7. **`DEBRIEF_LANGUAGE_JUDGE__MODEL` gpt-5-mini** (ally-ai config.py:314). Never falls back.
8. **Prod `prompts.model` rows pinned to gpt-5 / gpt-5-mini** (DB, not code). Beat every default above; query before 11 Dec.
9. **Pickers**: `llm_models` rows (migration 1880000000000:53-54), registry :132-133, ally-web models.ts:24-27. Admins can still pick dead models.
10. Low impact: handbook-run.service.ts:116 (cost preview only), `OPENAI_AUTOFILL_MODEL` (config.service.ts:827, unused) and .env.example:208.

---

# C. Shuts down 1 Apr 2027: gpt-5.1, gpt-5.4-nano (+ snapshots)

## C1. Live code defaults

**None.** gpt-5.4-nano appears nowhere. gpt-5.1 appears only as `gpt-5.1-mini`, a made-up "unknown model" fixture in tests: ally-be/src/llm/service/test/llm-model-crud.spec.ts:27, :34; ally-web/apps/ally-admin-dashboard/e2e/billing.fixture.ts:128, :174, :176, :269, :270; e2e/billing.e2e.ts:61; src/pages/LlmModelCatalog/__tests__/LlmModelCatalogPanel.test.tsx:53, :64, :81, :85. No live code, data or price entry names either model.

Caution for replacement choices: don't move the A/B defaults onto gpt-5.1 or gpt-5.4-nano, which retire on 1 Apr 2027.

---

# Appendix: AI task registry rows naming a retiring model

The registry is the admin AI Tasks screen's mirror of the defaults. `defaultModel` is not sent to the API. The middle column names what really serves each row; fix that, then update the row so the screen stays honest. 168 rows match: 73 in part A families (incl. 18 via `ALLY_AI_DEFAULT`), 95 in part B. Every FAST row (35) and REASONING row (60) resolves through `LLM_TIER_FLOOR` whatever its `defaultModel` says.

#### Registry rows, part A (ally-be/src/llm/constants/ai-task-registry.constants.ts)

| registry defaultModel | what actually serves it at runtime | rows (line id) |
|---|---|---|
| gpt-4o-mini | LLM_TIER_FLOOR.FAST (LLM_FAST_MODEL) | 33: 2189 image-studio-compose, 2401 strategy-agent-interpreter, 2531 strategy-agent-target-sorter, 2669 feedback-improvement-skill-mapping, 2683 mobile-release-whats-new, 2991 knowledge-personal-data-scan, 3011 handbook-distil, 3045 handbook-outline, 3099 handbook-change-grade, 3167 knowledge-book-chaptering, 3185 knowledge-conflict-judge, 3322 builder-discovery-plan, 3495 builder-rule-draft, 3511 builder-rule-match, 3698 course-copilot-journal, 3758 course-copilot-meta, 3826 course-copilot-researcher, 3903 course-copilot-summary, 3953 agent-builder-revise-plan, 3966 course-copilot-image-prompt, 4329 context-library-critic, 4344 context-library-adjudicate, 4359 context-library-consolidate, 4378 context-library-enrich, 4395 context-library-rerank, 4411 context-library-citation-check, 4426 context-library-query-plan, 4443 context-library-gap-label, 4463 context-library-agent-curate, 4493 whatsapp-campaign-draft, 4541 assistant-copilot-researcher, 4556 assistant-copilot-summary, 4573 assistant-copilot-catch-up |
| gpt-4o-mini-2024-07-18 (ALLY_AI_DEFAULT, line 602) | ally-ai TextGenerationConstants.DEFAULT_MODEL (no env) | 18: 631 session-summary, 644 session-summary-condense, 660 scribe-note, 674 scribe-note-map-segment, 689 scribe-note-speaker-roles, 703 scribe-note-repair, 715 dynamic-summary, 732 helpline-final-summary, 751 helpline-rolling-summary, 805 nudge, 816 scenario-evaluation, 834 scenario-evaluation-language, 853 supervisor-note-repair, 863 counselor-analysis, 873 content-enhance, 883 user-identification, 893 tag-positivity, 904 diarization |
| gpt-4o-mini | ally-ai-learn hard-coded default in code (see section 1) | 8: 195 agent-turn, 365 binary-classifier-detector, 377 helper-paraphrased-detector, 395 behaviour-detection, 413 report-counselor, 530 actor-evaluation, 549 v2v-tester-reply, 564 v2v-role-fidelity-judge |
| gpt-4o-mini | DEFAULT_BRANCHING_LLM_CONFIG (app/core/constants.py) | 2: 208 branching-instruction, 220 branching-chat-summary |
| gpt-4o-mini | KNOWLEDGE_AGENT__CRISIS_MODEL | 2: 1391 whatsapp-crisis-classify, 1406 whatsapp-crisis-subject |
| gpt-4o-mini | aiChat.model | 2: 2121 coaching-chat, 2136 debrief-chat-summary |
| gpt-4o-mini | SUPERVISOR_NOTES_MODEL / SUPERVISOR_NOTES_PROVIDER | 1: 276 supervisor-note |
| gpt-4o-mini | INTERIM_REPLY_MODEL / INTERIM_REPLY_MODEL_PROVIDER | 1: 294 interim-reply |
| gpt-4o-mini | Default on GuardrailEvent (guardrail_event.py) | 1: 354 guardrail-detector |
| gpt-4o-mini | _EVALUATOR_MODEL (app/core/scenario_report/evaluator.py) | 1: 431 report-evaluator |
| gpt-4o-mini | HELPLINE__RISK_MODEL | 1: 771 helpline-risk-screen |
| gpt-4.1-mini | HELPLINE__TURN_MODEL | 1: 793 helpline-copilot-turn |
| gpt-4o-mini | KNOWLEDGE_AGENT__TRANSLATE_MODEL | 1: 1418 whatsapp-translate-query |
| gpt-4o-mini | imageStudio.judgeModel | 1: 2226 image-studio-judge |

#### Registry rows, part B (ally-be/src/llm/constants/ai-task-registry.constants.ts)

| registry defaultModel | what actually serves it at runtime | rows (line id) |
|---|---|---|
| gpt-5-mini | LLM_TIER_FLOOR.REASONING (LLM_REASONING_MODEL) | 58: 1813 autofill-field, 1827 autofill-enhance-field, 1852 autofill-agent-field, 1874 autofill-event-field, 1994 track-quiz-grading, 2009 skill-experiment-challenger-job, 2042 stage-director-memory-mapping, 2056 track-memory-fold, 2106 voice-note-extract, 2293 ux-signals, 2318 pm-agent-critic, 2338 pm-agent-lessons, 2363 product-manual-chat, 2383 product-manual-agent, 2418 strategy-agent-researcher, 2452 strategy-agent-writer, 2467 strategy-agent-critic, 2483 strategy-agent-questions, 2499 strategy-agent-drift, 2515 strategy-agent-themes, 2546 strategy-agent-target-focus, 2588 foundational-skills-judge, 2613 foundational-skills-benchmark-judge, 2639 helpline-qa-judge, 2704 product-updates-consolidate, 2748 roadmap-ai, 2769 product-planning-ai, 2786 roadmap-idea-title, 2833 ai-lab-run, 2884 skill-experiment-judge, 2901 skill-experiment-designer, 3062 handbook-order, 3081 handbook-chapter-write, 3120 handbook-revise, 3142 handbook-restructure, 3286 builder-prd-review, 3303 builder-prd-recheck, 3340 builder-eval-admin, 3355 builder-eval-judge, 3374 builder-correction-classify, 3464 builder-session-ask, 3480 builder-work-ask, 3654 course-copilot-blueprint, 3670 course-copilot-article, 3685 course-copilot-quiz, 3713 course-copilot-annotation, 3729 course-copilot-scenario-quiz, 3745 course-copilot-bucket-sort, 3775 course-copilot-blueprint-critic, 3792 course-copilot-course-analyst, 3809 course-copilot-answer-key-check, 3842 course-copilot-review, 3864 course-copilot-landing-page, 3887 course-copilot-ally-notes, 3919 course-copilot-roleplay-brief, 3937 course-copilot-roleplay-fit-check, 4287 context-library-overview, 4311 context-library-extract |
| gpt-5-mini | ally-ai dispatch default: KNOWLEDGE_AGENT__DEFAULT_MODEL / __FALLBACK_MODEL (unless prompt row) | 19: 1376 whatsapp-answer, 1435 whatsapp-agent-step, 1452 chatbot-memory-check, 1470 apply-safety-judge, 1487 safety-rule-judge, 1504 chatbot-conversation-summary, 1519 onboarding-builder-step, 1533 onboarding-extract-facts, 1547 onboarding-classify, 1561 onboarding-gaps, 1576 onboarding-setup-answers, 1591 onboarding-rows, 1605 onboarding-purposes, 1619 onboarding-draft, 1633 onboarding-change, 1648 owner-instructions-check, 1675 safety-pack-release-suite, 1689 checkup-judge, 1704 checkup-questions |
| gpt-5-mini | courseCopilot.model | 2: 1928 roleplay-interview, 3635 course-copilot-interview |
| gpt-5-mini | assistantCopilot.model | 2: 4521 assistant-copilot-turn, 4594 assistant-copilot-interview-turn |
| gpt-5-mini | DEBRIEF_LANGUAGE_JUDGE__MODEL | 1: 985 debrief-language-judge |
| gpt-5-mini | characterInterview.model | 1: 1900 character-interview |
| gpt-5 | roadmapCopilot.model | 1: 2813 roadmap-opportunity-copilot |
| gpt-5 | ally_guide release modelRouting.orchestrator | 1: 4020 guide-orchestrator |
| gpt-5-mini | ally_guide release modelRouting.sentinel | 1: 4039 guide-sentinel |
| gpt-5 | ally_guide release modelRouting.tutor | 1: 4058 guide-tutor |
| gpt-5 | ally_guide release modelRouting.outreach_writer | 1: 4076 guide-outreach |
| gpt-5 | ally_guide release modelRouting.assessor | 1: 4100 guide-assessor |
| gpt-5 | ally_guide release modelRouting.coach | 1: 4121 guide-coach |
| gpt-5 | ally_guide release modelRouting.memory_curator | 1: 4139 guide-memory-curator |
| gpt-5-mini | ally_guide release modelRouting.summariser | 1: 4157 guide-summariser |
| gpt-5 | ally_guide release modelRouting.evaluator_critic | 1: 4208 guide-evaluator-critic |
| gpt-5 | ally_guide release modelRouting.red_team | 1: 4242 guide-red-team |
| gpt-5 | ally_guide release modelRouting.curator | 1: 4264 guide-curator |
