# MESH1 Step 0: what's there today, OpenRouter, cost, and the plan (14 Dec 2026)

**For:** Shehbaz, for Stop 1. **Branch:** `feat/agents-v2-mesh1`, from `origin/master` @ `d9876dd4c`. Read-only: no product code changed.

**CM1:** merged to master (#495, 7 Dec). I can't see whether it is **deployed**. The brief says building starts after it is merged *and* deployed, so please confirm.

**Sources:**
- The code on master, read by three read-only passes and spot-checked.
- OpenRouter's live docs and public API (`/api/v1/models`, `/models/{id}/endpoints`, `/endpoints/zdr`, `/embeddings/models`, `/audio/*/models`, `/images/models`) and its status page, all **checked 14 Dec 2026**. Every request was unauthenticated, so I made no live calls with a key.

---

## 1. Summary

- **ally-ai already has one hook.** Every Good Bots text call in ally-ai goes through one function, `generate_structured` (`ally-ai/app/core/llm/dispatch.py:1008`). Three kinds of Good Bots call skip it: embeddings (LangChain `OpenAIEmbeddings`), WhatsApp voice notes (Sarvam over httpx, then OpenAI Whisper directly), and nothing else.
- **ally-be has two hooks.** Good Bots calls made inside ally-be go through `LlmCompletionService.complete`, and every provider adapter is built by one factory, `AgentLlmProviderFactory.create` (`ally-be/src/llm-agent/service/agent-llm.factory.ts`). The copilot's main turn uses the factory but skips the completion service. So the factory is the one hook for ally-be.
- **OpenRouter serves every model we use** for Good Bots text and embeddings, at the same list price as OpenAI direct, with no markup on tokens. It adds **5.5% on card top-ups**.
- **The big catch is zero data retention.** For OpenAI models, the only strict zero-retention endpoints on OpenRouter are **Azure's**. OpenAI's own endpoints are "Safety Retention": they may keep data to prevent abuse, never for training. So "no-retention only" means every OpenAI call runs on Azure. Latency and quality on Azure have to be measured at Stop 2 (decision 1).
- **HIPAA:** I found no public statement that OpenRouter signs a BAA. The docs mention "HIPAA workspaces" only in passing, and there is no India region (EU and US only). **This needs an answer from OpenRouter before any real conversation goes through it** (decision 2).
- **The call log should be a new table.** Today's `llm_usage` has no cost, latency, failure or fallback columns and no retention. Some in-process chatbot calls are counted as "Other Ally products" on the Costs page.
- **Speech:** Sarvam isn't on OpenRouter, so WhatsApp voice notes keep Sarvam behind the router interface. Whisper, as the fallback, is on OpenRouter.

---

## 2. Every Good Bots model call today

Line numbers are the registry rows in `ally-be/src/llm/constants/ai-task-registry.constants.ts`. "GS" means through `generate_structured`.

### 2a. In ally-ai (all reached from ally-be over HTTP)

| Job (registry row) | Where | Default model (where set) | SDK | Time limit | Notes |
|---|---|---|---|---|---|
| `whatsapp-agent-step` (1509) | `agent_runtime/conversation.py:116` | gpt-5.4-mini (`KA.DEFAULT_MODEL`). The Skills Store `ally_ai_agent_system` row and `chatbots.model` can override it | GS, OpenAI | What's left of the run cap (45 s; ally-be sends ≤ 60). No SDK retries | Effort `low`; `minimal` (→ `none`) on upset turns or greetings. Streams |
| `whatsapp-crisis-classify` (1447) | `knowledge_agent/agent.py:319` | gpt-6-luna (`KA.CRISIS_MODEL`) + Skills Store | GS | 12 s, no retries. **ally-be owns the 6 s budget and the 3 s hedge** | Registry `task: null`, but ally-ai does emit a task label (mismatch) |
| `whatsapp-crisis-describe` (1462) | `agent.py:430`, 2 samples in parallel | gpt-6-luna; gpt-5.4-mini raced after 2.5 s | GS | 12 s | Effort `none` |
| `whatsapp-crisis-subject` (1479) | `agent.py:538` | gpt-6-luna | GS | 12 s | Care-team bots |
| `whatsapp-translate-query` (1495) | `agent.py:237`, from the search tool | **gpt-4o-mini, which shuts down 14 Jan** (CM1 table: Assistants, move by 20 Dec) | GS | **No timeout set** | `task: null` mismatch |
| `whatsapp-answer` (1424) | `agent.py:942` | Skills Store, else KA default | GS | none | v1. Only the WhatsApp admin test console still uses it |
| `chatbot-memory-check` (1529) | `memory_lines/service.py:85` | KA default + Skills Store | GS | 4 s | After the reply |
| `chatbot-conversation-summary` (1584) | `memory_lines/service.py:124` | same | GS | 12 s | |
| `apply-safety-judge` (1546), `safety-rule-judge` (1564) | `instructions_judge.py:44`, `rule_judge.py:41` | same | GS | 8 s | |
| `checkup-judge` (1785), `checkup-questions` (1800) | `checkup/grader.py:262`, `questions.py:104` | same | GS (judge `never_fallback`) | none | The judge must not fall back, because its scores are compared over time |
| `onboarding-*`, 9 rows (1601–1716) | `builder/tasks.py`, `builder/change.py` | same | GS | 45 s per step, 40 s for extract | Effort `low` for extract and the builder step |
| `knowledge-search-embedding` (1815), `knowledge-index-embedding` (1848) | `knowledge_chunk_service.py:432`, `:211` | text-embedding-3-small (`EmbeddingConstants.MODEL`) | **LangChain `OpenAIEmbeddings`, not GS** | none; retries on 429 | Vectors in Weaviate. Changing the vendor serving them must give the same vectors |
| `whatsapp-voice-note-transcribe` (673) | `voice_notes/service.py:144` → `:170` | Sarvam `saarika:v2.5`, then `whisper-1` | **httpx + direct `OpenAI()`** | 20 s | Not on OpenRouter: Sarvam |

The **reply check** named in the brief makes no model call. `agent_runtime/check/*` is code only. The model reply screen is `output-screen` in ally-be (below).

### 2b. In ally-be (in-process)

All of these go through `LlmCompletionService.complete`. The model comes from the request, then the prompt row, then `LLM_FAST_MODEL`/`LLM_REASONING_MODEL`, then the built-in floor (FAST gpt-4o-mini, REASONING gpt-5.4-mini). On an error they fall back once to OpenAI.

| Job (row) | Where | Tier / model | Time limit |
|---|---|---|---|
| `exact-answers-match` (5275) | `chatbot/exact-answers/chatbot-exact-answers.service.ts:123` | FAST, gpt-4o-mini | 3 s |
| `output-screen` (5436) | `chatbot/safety/output-screen.service.ts:79` | FAST | 4 s, fails closed |
| `session-library-suggest` (5292) | `chatbot/sessions/session-suggest.service.ts:49` | FAST | 3 s |
| `practice-step-*`, 3 rows (5381–5415) | `chatbot/sessions/practice-model.service.ts:148` | FAST | 10 or 15 s |
| `knowledge-conflict-judge` (3711) | `chatbot/knowledge/answer-conflict.service.ts:251` | FAST | 10 s |
| `whatsapp-campaign-draft` (5111) | `whatsapp/campaigns/campaign-draft.service.ts:114` | FAST | 30 s |
| `knowledge-book-chaptering` (3685), `knowledge-personal-data-scan` (3514) | `knowledge-base/…` | FAST | 60 s / 20 s |
| `assistant-copilot-*`, 7 rows (5175–5311) | `assistant-copilot/…` | FAST | **none set** |
| `copilot-eval-judge` (5355) | `assistant-copilot/eval/…:454` | REASONING | 5 min a run |
| **`assistant-copilot-turn` (5131), `-interview-turn` (5328)** | `assistant-copilot-orchestrator.service.ts:307`: **the factory directly, not the completion service** | gpt-5.4-mini (prompt row → `ASSISTANT_COPILOT_MODEL` → REASONING) | 8 tool rounds, 2 retries, no fallback |

**No Good Bots call in ally-be uses a vendor SDK directly.** Every direct `new OpenAI(...)` in ally-be belongs to another product.

Outside Good Bots, and staying where they are (plan rule 9): roleplay and Learn, Guide, Course Copilot, Product Hub, the strategy agent, debrief, helpline, scribe and summaries, builder (the internal coding agent), and others. In ally-be that's about 45 in-process calls; in ally-ai, 6 client factories and about 8 direct clients.

### 2c. What the router must respect

- **The Skills Store row and `chatbots.model` can name a model.** Today `higher_quality` stores `openai/gpt-5.4`. The router keeps that order (request → prompt row → job default) and only changes **how** the chosen model is reached.
- **Effort and temperature:**
  - ally-ai sends effort only to models matching `^(o\d|gpt-[5-9])` (fixed 11 Dec).
  - It never sends `temperature: 0`, because of the `if temperature and not reasoning` check at `dispatch.py:887`.
  - On OpenRouter, an effort a model doesn't support is mapped to the nearest one. Temperature is ignored by the gpt-5.x and gpt-6 models.
  - **The router passes both exactly as today, so outputs match.** The temperature-0 quirk is noted, not fixed, in this block.
- **Usage reporting:**
  - ally-ai sends every call's tokens to ally-be over SQS (`llm_usage` message), with the run, bot and conversation from the `X-Ally-Usage` header.
  - The ally-be processor writes `usage_events` (priced; this feeds the Costs page) and `llm_usage`.
  - In-process ally-be chatbot calls write only `llm_usage`, with no `run_id` or `kind`, so the Costs page puts them under **"Other Ally products"** (`cost-report.service.ts:244`).

---

## 3. OpenRouter today (checked 14 Dec 2026)

### 3a. Our models on OpenRouter

Prices are USD per 1M tokens, input / output. No model below has an `expiration_date` set.

| Our model | OpenRouter id | List price | Providers | **Strict zero-retention providers** |
|---|---|---|---|---|
| gpt-6-luna (crisis) | `openai/gpt-6-luna` | 0.10 / 0.50 | openai (+flex, fast), azure, vertex, bedrock | **azure only** |
| gpt-5.4-mini (answers, copilot, fallbacks) | `openai/gpt-5.4-mini` | 0.75 / 4.50 | openai, azure | **azure only** |
| gpt-5.4 (`higher_quality`) | `openai/gpt-5.4` | 2.50 / 15.00 | openai, azure | azure only |
| gpt-4o-mini (FAST tier, translate; shuts down 14 Jan) | `openai/gpt-4o-mini` | 0.15 / 0.60 | openai, azure | azure only |
| gpt-5.6-luna, gpt-6.1-terra (CM1's other candidates) | `openai/…` | 0.20 / 1.20; 1.00 / 5.00 | openai, azure, + | azure only |
| text-embedding-3-small | `openai/text-embedding-3-small` | 0.02 | openai, azure | **azure only** |

- Other models are available for Stop 2 comparisons: Claude Haiku 5.5 (0.10 / 0.50) and Sonnet 5.5 (2 / 10), strict zero-retention on Bedrock and Vertex; Gemini Flash and Flash-Lite (Vertex is Safety Retention only).
- A retired model returns 404 "no endpoints for this model found".
- The models API has an `expiration_date` field. The model check can read it.

### 3b. Zero data retention

- **Per request:**
  - `provider: { zdr: true }` keeps the call on zero-retention endpoints.
  - `data_collection: "deny"` excludes providers that train or store.
  - Both can only tighten account settings, never loosen them.
- **Account level:** zero retention can be enforced per model group (OpenAI, Anthropic, Google, others). Self-serve accounts default to "Allow Safety Retention"; we would set **"ZDR only"**.
- **If no provider meets the rule:** the docs say **503** "no available model provider that meets your routing requirements". Not verified live. The router treats it as a failure and moves to the job's fallback. It never loosens the rule.
- **OpenRouter's own logging:** it keeps metadata only (tokens, latency), unless you opt in to logging. Exception: since 27 Oct 2026, every request is screened in flight for CSAM, and flagged content may be kept.
- **Comparison with today:** today we call OpenAI directly. Unless Ally has a zero-retention agreement with OpenAI, that is the same "Safety Retention" tier. I can't see Ally's OpenAI contract, so please confirm.

### 3c. Speech, voice, images, embeddings

| Kind | On OpenRouter? | What we use | Plan for MESH1 |
|---|---|---|---|
| Embeddings | Yes, `/api/v1/embeddings`, 43 models | text-embedding-3-small | Route through, **only if** Azure's vectors match OpenAI's on a test set (cosine ≥ 0.9999). Otherwise every bot would need re-indexing. Last job switched |
| Speech-to-text | Yes, `/api/v1/audio/transcriptions`, 36 models (whisper-1, gpt-4o-transcribe, deepgram nova-3, ElevenLabs Scribe, Google Chirp) | Sarvam saarika:v2.5, then whisper-1 | **Sarvam isn't served.** It stays on Sarvam directly, behind the router interface. Whisper (the fallback) can route through. Per-model prices aren't in the API |
| Text-to-speech | Yes, `/api/v1/audio/speech`, 46 models (ElevenLabs, Deepgram, Gemini TTS) | Good Bots voice replies aren't live in this repo's Good Bots path | Out of scope; listed only. No OpenAI TTS and **no Sarvam or Hume** |
| Images | Yes, `/api/v1/images`, 67 models | No Good Bots image generation | Out of scope |

This matches plan decision 4: text and embeddings in MESH1; the rest listed with a direct-vendor plan.

### 3d. Price, limits, outages

- **Price:**
  - No markup on tokens.
  - **Card top-up fee 5.5% (minimum $0.80)**; crypto 5%; Business plan 8%; Enterprise negotiated.
  - Failed and fallback attempts are not charged.
  - **BYOK** (our own OpenAI or Azure key through OpenRouter): free up to $25,000 a month of list-price usage, then 5%.
- **Rate limits:**
  - No plan-based limit on paid models. The provider's own limits apply.
  - More keys don't raise capacity.
  - 402 means out of credit. Low-balance prepaid accounts get an "in-flight spending budget", and latency rises when the balance is in single-digit dollars. **Auto top-up must be on.**
- **Outages:**
  - Status page, 90 days to 14 Dec: Chat 99.99%, Embeddings 100%.
  - OpenRouter retries other providers automatically, and a `models: [...]` list adds model fallback.
  - Codes: 408, 429, 502 (model down), 503 (no provider meets the rule), 504.
  - No figure is published for added latency ("minimal"). We'll measure it at Stop 2.
- **Usage in the response:** every response carries `usage.cost` and the provider. `GET /api/v1/generation?id=` gives provider, latency and cost after the fact. **The call log gets the real cost from OpenRouter**, not from our price table.
- **Keys:** a Management API key can create keys with USD limits and resets (for MESH2). Per-key guardrails can restrict models, providers and zero retention.

---

## 4. What changes in cost

I didn't run anything against production or against the shared `ally_local`. Volumes need one read-only query, for you to run (last 30 days, Good Bots only):

```sql
-- Good Bots model spend by kind and model, last 30 days (read-only)
select kind, "modelName", count(*) calls,
       sum("inputTokens") in_tok, sum("outputTokens") out_tok,
       round(sum("costMicros")/1e6, 2) cost_usd
from usage_events
where "createdAt" > now() - interval '30 days'
group by 1, 2 order by cost_usd desc;
-- plus the in-process chatbot calls the Costs page misses:
select task, model, count(*), sum("totalTokens")
from llm_usage
where "occurredAt" > now() - interval '30 days'
  and metadata ? 'chatbotId' and not (metadata ? 'run_id')
group by 1, 2 order by 4 desc;
```

(Column names checked against the entities and `cost-report.service.ts`.)

**The arithmetic, whatever the volumes:**

| Route | Token price | Fee | Total vs today |
|---|---|---|---|
| Today, OpenAI direct | list | none | 1.00× |
| OpenRouter on Ally credit, by card | list (same) | 5.5% on top-ups | **1.055×** |
| OpenRouter, BYOK with Ally's own Azure key | Azure list | free under $25k a month | **1.00×**, but needs an Azure OpenAI account and contract |
| OpenRouter, Enterprise | list | negotiated (invoicing, SLA) | ≤ 1.055× |

What could move it further:
- **Cached-input discounts:** they need checking on Azure for the agent step, which is our biggest prompt.
- **Any discount Ally has with OpenAI:** it would be lost on the Ally-credit route.
- **The `:flex` half-price tier:** OpenAI direct only, so not zero-retention.

**Rough size:** at **$X** a month of Good Bots model spend today, the card fee is **0.055 × X**. Once your query gives X, I'll put the figure into the Stop 2 table.

---

## 5. The plan

### 5a. Shape

```
ally-be (in-process call)            ally-ai (GS / embeddings / voice)
   │ LlmCompletionService              │ generate_structured / embed / transcribe
   │ AgentLlmProviderFactory           │ dispatch.resolve_target
   └──────► router (job → route) ◄─────┘    (one table, two runtimes)
              │ OpenRouter, zdr:true, data_collection:deny   (switch on, job on)
              │ today's vendor path                          (switch off, or job off)
              ▼
         call log row (ids, tokens, cost, ms, ok/failed, fallback, router version)
```

- **One router table, in code.** The jobs are registry ids, marked Good Bots by a new `router` field on each registry row.
- **Each runtime has its own copy, with a test that keeps them equal:**
  - ally-be: `src/llm/router/router-table.ts` <!-- docs-path-lint: planned -->
  - ally-ai: `app/core/llm/router_table.py` <!-- docs-path-lint: planned -->
  - The test: the ally-ai copy is generated from the ally-be one into a checked-in JSON file, and CI fails if they differ.
- **Each row holds:** job id, kind, model, fallback model, time limit, the provider rules (`zdr: true`, `data_collection: "deny"`, provider allowlist), `neverFallback`, and per-environment overrides.
- **Model order is unchanged:** request or `chatbots.model` → Skills Store prompt row → router table default. The router turns the chosen model into an OpenRouter id (`openai/…`) and applies the account and bot **allowlist hook**, which is empty for now (`allowedModels(accountId, botId)` returns "anything").

### 5b. Files

**ally-ai**
- `app/core/llm/router.py`: `route(job, model)` returns the target: OpenRouter or today's vendor.
- `app/core/llm/router_table.py` and `router_table.json`. <!-- docs-path-lint: planned -->
- `dispatch.py`:
  - add an `openrouter` target in `resolve_target`, using the OpenAI SDK with a `base_url` and Ally's OpenRouter key;
  - pass `provider` preferences;
  - turn off OpenRouter's own model fallback (`models` not sent), so **our** fallback is the only one and is logged.
- `embeddings/openai_embedding_client.py`: routed client.
- `voice_notes/service.py`: the Whisper fallback goes through the router; Sarvam is kept behind the same interface.
- `llm_usage/emitter.py`: add `job`, `provider_served`, `cost_usd` (from OpenRouter `usage.cost`), `latency_ms`, `ok`, `fallback_used` and `router_version` to the SQS message. Older ally-be versions ignore the extra fields.
- `model_shutdown.py`: also read OpenRouter `expiration_date` for every model in the router table, and look up each one's zero-retention providers.

**ally-be**
- `src/llm/router/` (router, table, allowlist hook).
- `llm-agent/provider/openrouter-agent.provider.ts`: an OpenAI-compatible adapter with a base URL and provider preferences. <!-- docs-path-lint: planned -->
- `agent-llm.factory.ts`: when the job is routed, return it.
- `LlmCompletionService`: pass the job, and write the call log.
- `src/llm/call-log/` (entity, service, retention task), plus the SQS processor writing the ally-ai rows.

**Both**
- Registry rows get `router: true` (Good Bots) and a job for each.
- Fix the 5 `task: null` mismatches.
- Each row gets a time limit where one is missing (`whatsapp-translate-query`; the copilot side calls).

**CI check:** `scripts/model-router-lint` (in Python and in TS):
- Under Good Bots paths (ally-ai `knowledge_agent`, `agent_runtime`, `memory_lines`, `checkup`, `builder`, `voice_notes`, `knowledge_base`; ally-be `chatbot`, `assistant-copilot`, `whatsapp`, `knowledge-base`, `bot-draft`), fail on any direct client construction: `OpenAI(`, `AsyncOpenAI(`, `OpenAIEmbeddings(`, `new OpenAI`, `agentLlmFactory.create(` without a job.
- Fail on any `complete(` / `generate_structured(` without a job id.
- There is a short allowlist for the router's own files.

### 5c. The call log (migration `1995710000000-CreateModelCallLog`, renumbered at build time)

Table `model_calls`. **No prompt or reply text.**

| Column | Notes |
|---|---|
| `id`, `occurred_at` | |
| `tenant_id`, `chatbot_id`, `conversation_id`, `run_id` | ids only, nullable |
| `job`, `kind` (completion, embedding, transcription) | |
| `model_requested`, `model_served`, `provider_served`, `route` (openrouter, direct) | |
| `input_tokens`, `output_tokens`, `cached_tokens`, `reasoning_tokens`, `audio_ms` | |
| `cost_usd_micros`, `cost_source` (openrouter, price_table) | |
| `latency_ms`, `ok`, `error_code` (e.g. 503_no_zdr_provider, timeout), `fallback_used` | |
| `router_version` | |

- **Indexes:** `(occurred_at)`; `(chatbot_id, occurred_at)` for "cost by bot this month"; `(job, occurred_at)` for "cost by job this week".
- **Retention:** a daily `model-call-log-retention` task through the existing scheduler deletes rows older than 13 months, in batches.
- **Why a new table, not more columns on `llm_usage`:**
  - `llm_usage` mixes every product and has no retention.
  - It doesn't record failures.
  - Adding nullable columns to a large, busy table is worse than a narrow new one.
  - `usage_events` and `llm_usage` keep being written exactly as today, so nothing that reads them changes.
- **Costs page:** `cost-report.service.ts` gets a "by job" breakdown and a "by model" view read from `model_calls`, and the in-process chatbot calls stop landing in "Other Ally products". This is in the Ally admin only; builders see nothing.

### 5d. Switching on, job by job, and back

- `MODEL_ROUTER_ENABLED` (off) in both services, plus `MODEL_ROUTER_JOBS`, a comma list of job ids.
- In ally-be it goes in `OPT_IN_SWITCHES` (`chatbot/safety/switches.ts`); in ally-ai it is a settings field.
- **Off, or a job not listed:** today's path, byte for byte. The call log is still written: `route = direct`.
- **Order:**
  1. Judges and builder jobs (`checkup-*`, `onboarding-*`, `apply-safety-judge`, `safety-rule-judge`): no visitor sees them.
  2. The copilot.
  3. Memory and summary.
  4. `exact-answers-match`, `output-screen`, sessions.
  5. `whatsapp-agent-step` (the answer).
  6. **The crisis jobs, after RX1 has merged and only with your sign-off.**
  7. Embeddings, after the vector check.
- **Rollback:** take the job out of `MODEL_ROUTER_JOBS`, or turn the switch off. There is no data to migrate back. The call log keeps the history.

### 5e. Fallback and the crisis path

- **Normal jobs:** on a timeout or error, the router tries the job's fallback model once, inside the same time limit, and logs `fallback_used`.
- **`neverFallback` jobs** (the checkup judge): fail instead.
- **The crisis jobs:**
  - ally-be's 6 s budget, 3 s hedge and keyword rules first: **all untouched**.
  - The 2.5 s gpt-5.4-mini race in `describe_risk` is untouched.
  - **Proposal (decision 3):** when the crisis job is routed and OpenRouter fails (5xx, 503 or timeout), the router's fallback is **OpenAI direct on Ally's key**, not another model on OpenRouter. An OpenRouter outage then can't push the crisis check down to keywords only.

### 5f. Model check

- Extend both shutdown checks to read OpenRouter `expiration_date` for every model in the router table, and flag a model with no strict zero-retention provider left.
- Add a per-job failure-rate alert from `model_calls`, on CM1's pattern: over 25% failed in 15 min with at least 10 calls; at most hourly; counts only.
- A model whose date has passed is never called: the router uses the fallback and alerts.

### 5g. Test bench (Ally only)

`ally-ai/scripts/model_bench.py --model <id> [--route openrouter|direct] --jobs answer,crisis,judge,…`

It reuses what exists:
- `evals/usecases/run.mjs` (about 330 answer cases: EN 274, HI 96, Hinglish 87, MR 1). **The Marathi cases are too few.** I'd add about 20 Marathi cases from the RX1 risk set's languages and from the MT findings.
- `crisis_model_compare.py`: the 48-case suite, 3 runs of 3, plus the 84 basics.
- The risk set (`src/chatbot/safety/risk-set/`), once RX1 has merged.
- The `/checkup/grade` judge.

It writes `evals/model-bench/results/<date>-<model>-<route>.json` and a markdown table: quality, p50 and p95, cost a call, failures, per job and per language.

**Stop 2's first run:** today's default per job, **direct vs OpenRouter-Azure**, so that the only thing that differs is the route.

### 5h. Risks

| Risk | What I'd do |
|---|---|
| Azure is slower, or throttles differently from OpenAI direct (strict zero-retention only allows Azure) | Measure it at Stop 2. Crisis is only switched last, and it has its own direct fallback |
| No BAA from OpenRouter | No real conversation goes through it until you have the answer (decision 2). The test bench runs on test data only |
| Embedding vectors differ on Azure | Cosine check first. If they differ, embeddings stay direct and that's written down |
| Low balance raises latency or causes 402s | Auto top-up and a balance alert |
| RX1 is changing the crisis path at the same time | Crisis jobs come last, after RX1 merges. Conflicts on crisis files stop me (prompt rule 5) |
| The Skills Store or `chatbots.model` names a model with no strict zero-retention provider | The router refuses and uses the fallback, which is logged, and the model check flags it daily |

---

## 6. Decisions for you

1. **Zero retention means Azure for every OpenAI model.** Recommend **yes**, strict ("ZDR only" for the OpenAI group), and measure Azure at Stop 2. The alternative is "Allow Safety Retention" (OpenAI direct stays eligible, no training), which is the same tier as today's direct calls.
2. **HIPAA and India.** OpenRouter publishes no BAA and no India region. Recommend: ask OpenRouter sales or the Trust Center before building past the call log. MESH1 can build the router, the call log and the bench with the switch off meanwhile. Who should ask?
3. **Crisis fallback when OpenRouter is down:** OpenAI direct on Ally's key (recommended), or another model on OpenRouter? Either way the keyword rules and the 6 s budget stay as they are.
4. **Billing route:** Ally credit by card (+5.5%), or BYOK with an Ally Azure key (no fee under $25k a month, needs an Azure contract), or Enterprise? Recommend **credit by card for MESH1** (simplest), and revisit at MESH2 with the real volumes. This is plan decision 2's question too.
5. **Embeddings:** route them only if Azure gives the same vectors; otherwise keep them direct. Agree?

---

## 7. Mismatches found (code vs docs)

- **`Ally Assistants Design.md`** (named in the brief and in CM1) isn't in any checkout I can see. I used the registry and the code for budgets instead.
- **Registry `task: null`** on `whatsapp-answer`, `-crisis-classify`, `-crisis-describe`, `-crisis-subject` and `-translate-query`, but ally-ai emits task labels for all five (`app/core/llm_usage/tasks.py:100-106`).
- **The registry's ally-ai fallback note** says gpt-4o-mini. That is true only for the legacy LangChain path; `generate_structured` falls back to gpt-5.4-mini.
- **ally-ai's shutdown check** doesn't see Skills Store, per-bot or hard-coded models (whisper-1, embeddings). ally-be's does see the Skills Store.
- **In-process chatbot calls** (output screen, exact answers, practice, conflict, campaign draft, chaptering, PII scan) count as "Other Ally products" on the Costs page.
- **`whatsapp-translate-query`** is still on gpt-4o-mini (shuts down 14 Jan) and has no timeout. CM1's table gives it to Assistants by 20 Dec. MESH1 won't move it, but its router row will.

## 8. Small choices I'll take unless you say otherwise

- Job ids are the registry ids, not new names.
- The switch lives in `OPT_IN_SWITCHES` (ally-be) and a settings field (ally-ai).
- Cost in the call log comes from OpenRouter's `usage.cost` when routed, and from today's price table when direct.
- The call log is written for direct calls too, so before and after can be compared.
- About 20 Marathi answer cases are added to the bench.
- `temperature: 0` keeps being dropped as today (no behaviour change). It's noted for a later block.
