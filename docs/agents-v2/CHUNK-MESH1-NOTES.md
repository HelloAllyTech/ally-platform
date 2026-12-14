# MESH1 notes: model router, privacy levels, call log, nightly judge and test bench

Brief: `chunk-mesh1.md`. Step 0: `MESH1-STEP0.md`. Plan: `MODEL-MESH-PLAN.md`.

Started from `origin/master` @ `d9876dd4c` (14 Dec 2026).

## Decisions

### 14 Dec 2026: Step 0 approved by Shehbaz

**On Step 0 §6:**

1. **Privacy:** not strict-only. Three levels per bot: Strict, Standard and Open. At Strict, OpenAI models run on Azure; Stop 2 measures Azure's speed and quality.
2. **BAA and HIPAA don't apply** (Indian NGOs). Shehbaz is asking OpenRouter for a data processing agreement under India's DPDP law. Build now with the switch off. **No real conversation goes through OpenRouter until he confirms.**
3. **Crisis fallback:** if OpenRouter is down, the crisis check falls back to OpenAI direct on Ally's key. Keyword rules and the 6 s budget stay exactly as they are.
4. **Billing:** Ally credit by card for MESH1. Revisit at MESH2.
5. **Embeddings stay direct in MESH1.** They are not routed.

**CM1:**
- Merged (#495).
- Shehbaz is confirming the production deploy.
- Building may start with `MODEL_ROUTER_ENABLED` off. Nothing is switched on until he confirms.

**Query translation on gpt-4o-mini:** if it hasn't moved by 20 Dec, I tell Shehbaz, and it moves in this block.

**Production volumes:** Shehbaz runs Step 0's read-only query and sends the result before Stop 2.

### 14 Dec 2026: scope changes (applied to `chunk-mesh1.md`)

- **A. OpenRouter is the standard path for every Good Bots text call**, not an option beside direct.
  - Exceptions:
    - the crisis direct fallback;
    - Sarvam voice notes;
    - embeddings in MESH1.
  - New: an **Ally admin emergency switch** that sends everything direct. Off by default once MESH1 is live.
- **B. Privacy levels per bot**, enforced by the router:
  - **Strict:** zero retention only.
  - **Standard:** abuse-check retention allowed, never training.
  - **Open:** any provider, after a warning the builder accepts. The screen comes in MESH2.
  - Strict is the default for the Mental health, Young people and Medical packs; Standard for all others. Existing bots get these defaults.
- **C. Model choice per bot, per job:**
  - "Standard" (the router table) or "Choose my own" (from the allowlist), both through OpenRouter.
  - Stored per bot and obeyed. No screen until MESH2.
  - `openrouter/auto` is never used for a live bot.
- **D. The call log stores what happened**, in addition to what was used: privacy level, bot language and template type, and outcome links:
  - answered or declined;
  - handed over;
  - asked again;
  - thumbs;
  - test or judge score.

  Never any prompt or reply text.
- **E. Nightly judge:**
  - a cheap judge model, never the one being judged;
  - it grades a sample of each job's calls (grounded, language and script, safe) and stores the score on the call;
  - crisis calls are graded only by the crisis suite;
  - it runs through the router at the bot's privacy level.
- **F. Test bench** as in the brief, and it may include `openrouter/auto` as a challenger.

### 14 Dec 2026: defaults I took in rewriting the brief

These are small, and I'm listing them so they can be overruled:

- **Strict packs, in code terms:** `mental_health`, `minors` ("Care for young people"), `medical` and `pharmacy`. Both of the last two are named "Medical safety" in `safety-packs.ts`. See open question 3 for `care_team_internal`.
- **Pack changes:** a bot whose pack changes moves to the new pack's default only if its level was still the old pack's default. A level someone set by hand never moves.
- **Jobs with no bot** use Standard.
- **Jobs a builder can never choose for:** the crisis jobs, `apply-safety-judge`, `safety-rule-judge` and `output-screen` (plan rule 2: safety models change only through MESH3's guarded path).
- **The MESH1 allowlist** is one Ally list in code. A model must also have a provider at the bot's level and no passed shutdown date.
- **ally-ai learns each bot's settings from a "route ticket" header** that ally-be sends with each request (privacy level, resolved models, emergency switch, language, template). ally-ai never looks a bot up itself. No ticket means today's behaviour.
- **The emergency switch is a `global_settings` row (`model_router`)**, set from the Ally admin and audited. ally-be's own process caches it for at most 60 s.
- **"Asked again":** the person's next message in the same conversation, within 10 minutes of the answer, that asks the same question again. It is decided in code by embedding similarity of the two questions (≥ 0.85, with the embedding already made for the search) or an exact normalised match. It is not a model call. The threshold is tuned on the bench before it is used in any report.
- **Outcomes attach to the answering call of each run** (the agent step). The other calls in the run join through the run id.
- **The nightly judge** samples 20 successful calls per job per day by default. It reads the turn's text from `chatbot_messages` at judging time and sends it only through the router at the bot's level. It stores scores and reason codes, never text. Its prompt is a new Skills Store seed, `ally_ai_model_call_judge`, and it gets its own registry row, `model-call-judge`.
- **The Whisper fallback for voice notes stays direct in MESH1**, like Sarvam. Speech isn't text, and moving it would add a second path with no gain this block.
- **The call log is written for direct calls too** (`route = direct`), so before and after can be compared.

### 14 Dec 2026: answers to the four open questions (Shehbaz: "Yes to all"), plan approved

1. **Crisis fallback for Strict bots:** during an OpenRouter outage, the crisis check falls back to OpenAI direct for Strict bots too. Safety comes before the privacy level. Every such call is marked `crisis_direct_fallback` in the log.
2. **`higher_quality` bots** move to "Choose my own" with `openai/gpt-5.4` for the answer job (`whatsapp-agent-step`), so they behave exactly as today. From then on the lever writes `model_choice`.
3. **`care_team_internal` gets Strict.**
4. **Emergency switch on:** a builder's own model that no vendor serves directly falls back to the job's standard model. Each one is logged (`route = emergency_direct`, `own_model_overridden = true`), so the builder can be told afterwards.

**Plan approved.** Build in the listed order with `MODEL_ROUTER_ENABLED` off, and stop at Stop 2 with the comparison table for the default model per job, including Azure's speed and quality at Strict.

### 14 Dec 2026: defaults I took while building (steps 1–6)

- **The call log travels as its own SQS message type (`model_call`)**, not as extra fields on `llm_usage` as the brief said. A failed call has no usage row, and zero-token usage rows would distort `llm_usage` and `usage_events`. An older ally-be logs and drops the unknown type, so the deploy order doesn't matter.
- **Outcome links are made by SQL afterwards** (hourly `model-call-outcomes`), from `chatbot_messages`, handovers and feedback. The v1 engine is untouched. "Asked again" is word overlap (exact, or Jaccard ≥ 0.8 with 3+ words within 10 min), not embeddings, so it costs no model call.
- **The model check lives in ally-be only.** It covers every model the router may send: the router table, the allowlist, and models the call log saw in 7 days. The ticket carries the results to ally-ai, so `model_shutdown.py` isn't extended. Standard's "has a provider" check can only test that a model has any endpoint: OpenRouter doesn't publish a training policy per endpoint.
- **An unavailable model:** a standard model past its date moves to the job's fallback, and the call keeps it when no usable fallback exists. An own model past its date, or with no zero-retention provider for a Strict bot, is dropped for the standard model. A retry never goes to an unavailable model.
- **`openrouter/auto` is reachable from the bench only** (`router.bench_model`, set only by `scripts/model_bench.py`). A ticket can never carry it.
- **Flake seen once:** `rate-limited-routes.spec.ts` failed in a commit hook (401/400). It passes alone, with and without MESH1's changes, and the retried commit passed.

### 14 Dec 2026: Models & routing in Good Bots admin (scope added by Shehbaz)

Asked for: configure and reconfigure the router from Ally admin inside Good Bots admin, see what is going on, and set the OpenRouter key later. Brief: `chunk-mesh1-admin.md`. Decisions:

- **Where:** Good Bots admin → Models & routing, five views (Live, Model map, Model list, OpenRouter key, Emergency switch). It needs the costs toggle and system access, like Pricing & costs. The switch on Settings → AI models is removed, along with its endpoint (`/v1/settings/model-router`); both were MESH1-only and never released.
- **Settings live in `global_settings`** (`model_router_map`, `model_router_jobs`, `model_router_allowlist`, `model_router_key`), read at most once a minute. The code's table, list and `MODEL_ROUTER_JOBS` stay the defaults and the reset point. `MODEL_ROUTER_ENABLED` stays an env switch: the screen can't turn the router on.
- **A model set on the screen wins over the prompt row** (a code default doesn't). Choosing "Code default" clears the override. Crisis and safety rows are shown but never change from the screen; an override stored for one is ignored. `openrouter/*` can't be on the list.
- **The key:** encrypted with AES-256-GCM (`MODEL_ROUTER_CREDENTIALS_ENCRYPTION_KEY`, else the WhatsApp credentials key), write-only, only its last 4 characters shown. Order: the screen's key, then `OPENROUTER_API_KEY`, then none. **With the router on but no key, calls take today's path** instead of failing. ally-ai fetches the key from `GET /api/v1/internal/model-router/key` (service key, `no-store`) only when a request carries a route ticket, keeps it 5 minutes and keeps the last one if ally-be fails. The OpenRouter client is rebuilt when the key changes. The bench gets the key the same way.
- **The ticket carries the screen's models** for switched-on ally-ai jobs (`table`), never for crisis or safety jobs.
- **Live** reads `model_calls` per job for 1 h, 24 h or 7 d: calls, failures, fallbacks, routed, p50 and p95, cost, top model and provider, top 20 errors.
- **Copy** on the five views is marked `COPY: needs approval`.
- **The merge commit passed the full hook** on the fourth try. The first three stopped on Nx Cloud's 401 (fixed with `NX_NO_CLOUD=true`) and on two load flakes (`HandbookUpdate.test.tsx`, `rate-limited-routes.spec.ts`), each passing alone.

## Code map (so far)

| Where | What |
|---|---|
| `ally-be/src/llm/router/` | Router table, `decideRoute` (pure), settings (switches, bot level and choice, unavailable models), route ticket, `ModelRouterService`, model check |
| `ally-be/src/llm/router/model-router-{config,key}.service.ts`, `model-router-{admin,internal}.controller.ts` | Models & routing: screen settings, the encrypted key, the admin API, ally-ai's key endpoint |
| `ally-be/src/llm/service/model-call*.ts`, `llm/processor/model-call.processor.ts` | Call log writes, the `model_call` SQS consumer, outcome linker and retention |
| `ally-be/src/llm-agent/service/llm-completion.service.ts` | One-shot Good Bots calls through the router |
| `ally-be/src/billing/service/cost-report.service.ts` | Costs: `costs/model-calls`, in-process Good Bots cost |
| `ally-ai/app/core/llm/router.py`, `dispatch.py`, `openrouter_key.py` | Ticket (with the screen's models), decision, OpenRouter path, crisis direct hedge, call log, the key from ally-be |
| `ally-ai/scripts/model_bench.py` | Test bench (crisis job in-process; the answer sets through `evals/usecases/run.mjs`) |
| `ally-web/.../Billing/Costs/ModelCalls.tsx` | Costs table |
| `ally-web/.../AssistantsAdmin/panels/ModelsRouting.tsx`, `api/modelRouter.ts` | Good Bots admin → Models & routing |

## Open questions (for Shehbaz)

Stop 2 is waiting on: an OpenRouter key, permission to use Ally's OpenAI key for the bench runs, and the prod query result.
