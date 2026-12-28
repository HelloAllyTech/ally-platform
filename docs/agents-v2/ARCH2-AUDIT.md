# ARCH2 audit: Good Bots on master, 24 Dec 2026 (Stabilise Step 0)

Read-only audit of master `ad4b1db8a3`. Part 1 is the map (services, stores, queues, schedules, outside services, one message end to end per channel), duplicates, dead code, switches and tables. Part 2 is quality (vulnerabilities, CI, skipped tests, coverage, security, docs drift, models near shutdown). Local row counts come from a read-only session on the local database; production was not queried. The production query for unused tables is in Part 1 §6, for Shehbaz to run.

Summary:
- **One engine** (`ally-be/src/chatbot/engine/chatbot-engine.service.ts`, 4,036 lines) behind every channel; no shadow runs; the v1 answer fallback has 0 callers.
- **Three channels, not four:** the bubble is the chat page in an iframe. The chat page and WhatsApp each have their own copy of the limit and crisis gates (no single inbound gateway); the crisis keyword check runs up to 3 times per message.
- **Ungated leftover:** `POST v1/whatsapp/preview/ask` skips the engine, the crisis check and the output screen, and has no caller in ally-web.
- **Duplicates:** 4 Copilot conversation paths, 6 tool lists, 5 readiness checks, at least 8 language pickers, 5 layers of permission checks, 3 internal call-back routes, 3 WhatsApp webhook entry points.
- **Dead or nearly dead:** the old Copilot (`assistant-copilot/`, ~6.8k lines, live only with `MANAGER_ENABLED=false`); the CR4 plan/seat/subscription code (its tables still hold rows: drop only after a migration).
- **Switches:** ~45 catalogued, ~25 always on and removable; 5 not catalogued.
- **Quality:** ally-be 5 critical and 29 high known vulnerabilities (production deps), ally-web 2 critical and 50 high; ally-be CI 16 min; coverage crisis 91%, access 92%, guards 98%, lists 30%, money 43%; no global auth guard in ally-be; 66 AI jobs default to gpt-4o-mini (shuts down 14 Jan 2027).

---

# Part 1: map, duplicates, dead code, switches, tables


Repo `ally-platform` at master `ad4b1db8a3`. Every path is relative to `ally-be/src/` unless it starts with `ally-ai/` or `ally-web/`. Row counts come from local `ally_local`, run read-only (`set default_transaction_read_only=on`). Production was not queried. The older map in `docs/agents-v2/chunk-arch1.md` (14 Dec) is only a brief; it contains no audit output. <!-- docs-path-lint: ignore -->

## 1. Map

### Services
| Service | Good Bots role | Entry points |
|---|---|---|
| ally-be (NestJS) | Chatbot CRUD, the engine orchestrator, gates, crisis, credits, WhatsApp in and out, the Copilot relay, the model router | `chatbot/`, `whatsapp/`, `billing/`, `bot-draft/`, `copilot-core/`, `assistant-copilot/` (old), `llm/router/`, `llm/wisdom/`, `agent-gateway/` |
| ally-ai (FastAPI) | Agent runtime (LangGraph), the crisis classifier, the new Copilot graph, the onboarding builder, voice notes, knowledge ingest | `ally-ai/app/api/v1/endpoints/agent_runtime.py:70` `/run`, `:198` `/run/stream`; `copilot.py:85` `/runs`, `:107` `/resume`; `builder.py:37-103` (`/step`, `/extract`, `/rows`, `/change`…); `knowledge_agent.py` `/crisis-check`, `/answer` (v1) |
| ally-web admin | `/assistants`, `/assistants-admin`, the public `/chat/<id>`, and the widget loader | `ally-web/apps/ally-admin-dashboard/src/widget/loader.ts` (the bubble is an iframe of `/chat/<id>?embed=1`, :167-169) |

### Stores
- **Postgres** (`ally_local`): 179 tables match Good Bots or neighbouring prefixes. See §6.
- **Checkpoint DB** `ally_agent_runtime`: ally-ai's LangGraph checkpoints. Never drop it.
- **Redis key prefixes** (from template literals):
  - `bot:action:`, `bot:action-used:`, `bot:numbered:` (`chatbot/actions/action-token.service.ts`)
  - `agent:turn:`, `agent:offer:`, `agent:ended:`, `bot:preview-holds:` (`chatbot/agent-tools/list-consent.service.ts`)
  - `bot-page-ip:` (`chatbot/bot-page/bot-page-public.service.ts`)
  - `bot_check_in:` (`chatbot/follow-ups/follow-ups.ts`)
  - `inbox:<chatbotId>` (`chatbot/inbox/inbox-events.service.ts`)
  - `crisis_email:`, `crisis_staff:` (`chatbot/safety/crisis-alert.service.ts`)
  - `crisis:` (`bot-draft/checkup/crisis-suite.service.ts`, `copilot-core/verify/verify-safety.service.ts`)
  - `wa:rl:`, `wa:rl:notified:` (`whatsapp/service/whatsapp-rate-limit.service.ts`)
  - `whatsapp:` (`billing/service/whatsapp-pricing.service.ts`)
  - `bot-draft-blank:` (`bot-draft/blank/blank-chatbot.service.ts`)
  - `assistant_template:` (`bot-draft/templates/template-admin.service.ts`)
  - `page:` (`copilot-core/gateway/screen-tools/live-screens.service.ts`)
  - `bot:` (`copilot-core/memory/copilot-memory.ts`)
- **Weaviate collections** (`ally-ai/app/core/vector_db/constants.py:12-37`):
  - Good Bots: `KnowledgeChunk`, `KnowledgeChunkLarge`, `AgentMemory`.
  - Others: `Conversation`, `ReferenceDocument`, `RoadmapOpportunity`, `CharacterChunk`, `GuideLibraryChunk`, `DebriefKnowledgeChunk`, `MigrationHistory`.
  - Memory note: production Weaviate was read-only at 90% disk on 21 Dec.

### Queues (SQS env names; uses outside tests in brackets)
- `SQS_WHATSAPP_INBOUND_QUEUE_URL` [5]: WhatsApp webhook → consumer.
- `SQS_KB_INGEST_QUEUE_URL` [9]: knowledge ingest.
- `LLM_USAGE__QUEUE_URL` [6]: ally-ai usage feed → ally-be credits ledger (`billing/service/ledger.service.ts:470`).
- `SQS_LAB_RUN_QUEUE_URL` [2].
- Not Good Bots: `SQS_LEARN_MESSAGE_AND_EVENT_QUEUE_URL`, `SQS_TRANSCRIPTION_REQUEST_QUEUE_URL`, `SQS_AUDIO_FILE_RETRY_QUEUE_URL`.

### Schedules
All tasks run on `scheduler/service/scheduled-task-runner.service.ts:21-75`: @Cron ticks for 1min, `engine-1min` at :30, 2min, 5min, 15min, 30min, hourly, daily, weekly and monthly. Each tick takes a Postgres advisory lock. Good Bots tasks:

| Interval | Task | File:line |
|---|---|---|
| 1min | crisis-alert-minute-job | chatbot/safety/crisis-alert.service.ts:142 |
| 1min | inbox-auto-hand-back | chatbot/handover/handover.service.ts:125 |
| 1min | whatsapp-outbound-sends | whatsapp/outbound/outbound-jobs.service.ts:31 |
| 1min | whatsapp-campaigns | whatsapp/campaigns/campaign-jobs.service.ts:15 |
| engine-1min | engine-clock | chatbot/sentences/engine-clock.ts:71 |
| 5min | inbox-needs-person-email | chatbot/handover/handover.service.ts:128 |
| 5min | assistants-monitoring | chatbot/safety/assistants-monitoring.service.ts:91 |
| 5min | credits-release-expired | billing/service/ledger.service.ts:201 |
| 5min | bot-draft-crawl-resume | bot-draft/crawl/site-crawl.service.ts:208 |
| 5min | copilot-eval-resume (old Copilot) | assistant-copilot/eval/copilot-eval.module.ts:23 |
| 15min | whatsapp-reminders | whatsapp/outbound/outbound-jobs.service.ts:38 |
| hourly | crisis-flag-backfill | chatbot/safety/crisis-backfill.service.ts:56 |
| hourly | assistant-daily-stats | bot-draft/scorecard/scorecard.service.ts:270 |
| hourly | bot-draft-blank-cleanup | bot-draft/blank/blank-chatbot.service.ts:71 |
| hourly | whatsapp-retention-sweep | whatsapp/service/whatsapp-scheduler-registration.service.ts:21 |
| hourly | credits-share-notes / credits-monthly-renewals / billing-cost-alerts | billing/service/credit-warning.service.ts:49, credit-tools.service.ts:68, cost-alert.service.ts:47 |
| hourly | model-call-failure-rate / model-call-unpriced / model-retirement / model-router-strict-providers / model-call-outcomes | llm/router/model-router-check.service.ts:79-91, llm/service/model-call-linker.service.ts:66 |
| daily | credits-rebuild-counters | billing/service/ledger.service.ts:209 |
| daily | model-router-check, model-shutdown-check, model-call-log-retention, model-call-judge, model-wisdom | llm/router/model-router-check.service.ts:76, llm/service/model-shutdown.service.ts:51, model-call-linker.service.ts:69, model-call-judge.service.ts:84, llm/wisdom/wisdom.service.ts:124 |
| daily | assistant-media-purge, bot-image-purge | chatbot/media/media-library.service.ts:211, chatbot/bot-image/bot-image.service.ts:104 |
| daily | whatsapp-template-sync, whatsapp-gupshup-secret-expiry | whatsapp/outbound/outbound-jobs.service.ts:42, whatsapp/service/whatsapp-scheduler-registration.service.ts:26 |
| @Cron 03:30 | crisis numbers refresh | chatbot/crisis-numbers/crisis-numbers.service.ts:120 |
| @Cron every minute | Copilot scheduled reports | copilot-core/reports/copilot-schedule.service.ts:148 |
| setInterval | knowledge re-read sweeper | llm/router/recipe/knowledge-reread.service.ts:105 |
| setInterval | safety-pack release poll | bot-draft/safety-pack/releases/safety-pack-release.service.ts:146 |

### Outside services
| Service | Where |
|---|---|
| OpenAI (chat, embeddings, Whisper) | ally-ai throughout (18 files import openai, langchain_openai or google.genai); `llm/` model list `api.openai.com/v1/models` |
| OpenRouter | `llm/` (3 references to `openrouter.ai/api/v1`), `config/`, `ally-ai/app/core` router |
| Gemini (google.genai) | ally-ai only in language_quality/judge.py, pm/strategy agents and prompts/contracts.py; it is not on the Good Bots visitor path |
| Sarvam (STT/translate) | `ally-ai/app/core` (`api.sarvam.ai`); WhatsApp voice notes in `ally-ai/app/core/voice_notes/service.py`, with Whisper as fallback |
| Meta WhatsApp Cloud | `whatsapp/` (`graph.facebook.com`, 2 references) |
| Gupshup | `whatsapp/` and `config/` (`api.gupshup.io`, `partner.gupshup.io`) |
| AWS SES (email alerts) | `aws/service/ses.service.ts` |
| Slack | `helpline/` webhooks and `notification/` `chat.postMessage` (alert sending) |
| AWS SQS, S3 | queues above; media and documents |
| Deepgram, ElevenLabs | Learn only (`learn/`); not Good Bots |


## 2. One visitor message, end to end, per channel

Paths relative to `ally-be/src/` unless prefixed. Line numbers from `grep -n` on master (ad4b1db8a3).

### Shared core (all four channels land here)
| Step | Where |
|---|---|
| Engine entry `respond()` (release pin, usage context, wraps crisis help / risk handover / care-team footer / session) | chatbot/engine/chatbot-engine.service.ts:700 |
| `respondInContext`: gate verdict carried from channel → off reason (archived/paused/go-live-paused; **skipped for `test`** at :1344) → money/credit limits `limits.checkTurn` (:1366, billing/service/limits.service.ts:121) → `blockedDecision` (:1408) | chatbot-engine.service.ts:1330 |
| `respondUnlimited` → handover ask → `decide` | :1627, :1664, :1805 |
| Crisis check: free keyword layer `keywordCrisis`/`isCrisisKeyword` (:1778/:1161) then classifier `checkCrisis` → `aiService.checkWhatsAppCrisis` (:1680 → ai/service/ai.service.ts:870) → ally-ai `POST api/v1/knowledge-agent/crisis-check` (ai/constants/endpoints.constants.ts:80; ally-ai/app/api/v1/endpoints/knowledge_agent.py:74/127). Runs in parallel with the answer (:2454-2491), late verdict via `withLateListen` (:2156) | |
| Age gate | :1960, :1991 |
| `answer()`: exact answers first (`exactAnswerFor` :2796, screened :2807), then v2 run `agentRuntime.answer` (:2883) | :2363 |
| Runner → ally-ai: `AgentRuntimeRunner.answer` (chatbot/engine/agent-runtime-runner.service.ts:223), body `requestFor` (:457) with tool gateway URL (:603); `aiService.runAgent` / `runAgentStreaming` (ai.service.ts:1211/:1238) → ally-ai `POST /agent/run` and `/agent/run/stream` (ally-ai/app/api/v1/endpoints/agent_runtime.py:70/:198; runner ally-ai/app/core/agent_runtime/runner.py:99 `execute`, :221 `stream`; graph nodes agent/tools/check/presearch at graph.py:59-62) | |
| Tools: ally-ai tools node (ally-ai/app/core/agent_runtime/nodes/tools.py:38, gateway kind :65) → ally-be `POST v1/internal/agent/tools/:name` (chatbot/agent-tools/agent-gateway.controller.ts:23/:28) → `AgentGatewayService.call` (chatbot/agent-tools/agent-gateway.service.ts:80: run token verify :90, `AgentToolRegistry` lookup :93, chatbot/agent-tools/tools.ts:54) | |
| Output screen (harm list, Mental health bots) `screened` → `OutputScreenService.screen` | chatbot-engine.service.ts:2306/:2322/:3182; chatbot/safety/output-screen.service.ts |
| Decision → channel; `handover.afterDecision` per channel | below |

### (a) Chat page `/chat/<id>` (ally-web admin app)
1. Origin guard middleware — chatbot/bot-page/bot-page-guard.middleware.ts:29-34.
2. `POST v1/public/bots/:slug/messages/stream` — chatbot/bot-page/bot-page-public.controller.ts:35, :250 (`stream` :256).
3. `admit()` — chatbot/bot-page/bot-page-public.service.ts:1049: page available `page()` :547 → `BotPageService.findAvailable` (chatbot/bot-page/bot-page.service.ts:639, liveness check :647 = go-live/page-on) → `requireReady` (:1065, def :1870: visitor session, embed host check :1885, removed-from-list) → max chars :1071 → `firstRefusal` (:1086, def ~:1106: IP limit, hourly/daily per visitor, pre-chat questions, bot daily cap → 429/503) → if refused, `crisisAtGate` (:1089 → engine.crisisAtGate :1201 / engine :1196) lets a crisis through.
4. `respond()` — :1224: open conversation + intake :1239, store inbound `appendMessage` :1252, privacy fixed replies `privacy.beforeTurn` with crisis keyword :1270/:1278, `engine.respond(..., live)` :1301 (bot accessMode forced to ANYONE; streaming), handover :1350/:1362.
5. Reply: SSE `final` event written by controller :286 (heartbeat :281).

### (b) Website bubble (widget)
1. Loader script ally-web/apps/ally-admin-dashboard/src/widget/loader.ts:85 fetches `GET v1/public/widget/:slug` (chatbot/bot-page/widget-public.controller.ts:15/:20 → `widgetConfig` bot-page-public.service.ts:1794, origin `hostOk` :1801/:1862; frame policy :40 → :1829).
2. Loader opens an **iframe of the same bot page** with `embed=1` (loader.ts:167-169).
3. From there it is **identical to (a)**: same `/messages/stream`, same admit/respond. Differences only: visitor.embed host re-checked each message (:1885) and cost channel tagged bubble (:1284-1289). No separate engine path.

### (c) WhatsApp
1. Meta/Gupshup webhook `POST v1/webhook/whatsapp` — whatsapp/controller/whatsapp-webhook.controller.ts:73/:131: signature verify :134 (per-number app secret :209-214), **200 first** (:141), resolve number :155, `inboundProducer.enqueue` :165 → SQS `SQS_WHATSAPP_INBOUND_QUEUE_URL` (whatsapp/producer/whatsapp-inbound.producer.ts:38).
2. Consumer `@SqsListener` whatsapp/consumer/whatsapp-inbound.consumer.ts:31 → `inboundService.handle` :61 (DLQ :88).
3. `WhatsAppInboundService.handle` — whatsapp/service/whatsapp-inbound.service.ts:281: `resolveBot` :286 → settings :289 → **global `whatsapp_bot.enabled` DB switch** :326 (discard) → chatbot status :333 → contact/conversation :338-339 → abuse block :362 → `handleRateLimit` :438 (def :1167) with `crisisAtGate` :446 (def :1218 → engine.crisisAtGate :1239) → consent :487 → crisis keyword templates `templateService.isCrisisKeyword` :528 (chatbot/service/chatbot-reply.service.ts:65) → privacy fixed replies :544 → `engine.respond` :672 (no `live`, non-streaming) → handover :712/:717.
4. Reply: `reply()` :1715 → save outbound :1738 → provider `sendInteractive` / `sendNumberedOrText` / `sendInTurn` with retries :1777-1819 → afterReply :1934 (memory/summary).

### (d) Copilot preview (test console: Try it, drawer, Edit's Test column)
1. Live bot: `POST v1/chatbots/:id/test[/stream]` — chatbot/controller/chatbot.controller.ts:394/:407 (`@ChatbotRole(EDITOR)`, `@RequireFeatureToggle(WHATSAPP_BOT, VIEW)`) → `ChatbotService.test` chatbot/service/chatbot.service.ts:1189.
   Draft (Copilot): `POST v1/bot-drafts/:id/test[/stream]` — bot-draft/controller/bot-draft.controller.ts:504/:517 (`@AssistantScope('service')`, toggle EDIT) → `BotDraftPreviewService.test` bot-draft/service/bot-draft-preview.service.ts:~180: **`starterReply`** canned answer before any engine run when bot has nothing to answer from (:185, def ~:278; skipped on crisis keyword) → live version / prepare :188-192 → `chatbots.test` :195/:201/:237.
2. `ChatbotService.test`: access assert :1196, model check :1200, fake `preview-<uuid>` conversation :1201, settings :1245, `engine.respond` :1256 with `PREVIEW_CHANNEL` (chatbot/engine/chatbot-engine.types.ts:74, type `test`), preview rules :1274, write `lastTestedAt` :1286, preview writes :1317.
3. Engine differences for `test`: off/paused/go-live reason skipped (chatbot-engine.service.ts:1344); credits charged to builder's free balance via same `checkTurn` (:1364-1366); care-team approved-docs filter skipped (:3918); runner marks run `draft` (agent-runtime-runner.service.ts:666). Same crisis check, tools and output screen.
4. Reply: JSON or SSE (chatbot.controller.ts:436-441; bot-draft.controller.ts:546). No page/WhatsApp rate limits (no channel gate at all).

### Divergences
- Bubble = chat page in an iframe; only 3 real channel adapters (page, WhatsApp, test) feed one engine `respond()`.
- Channel gates are duplicated per adapter: page `firstRefusal`+`crisisAtGate` (bot-page-public.service.ts:1086/:1089) vs WhatsApp `handleRateLimit`+`crisisAtGate` (whatsapp-inbound.service.ts:438/:1218); preview has none.
- Crisis keyword layer is called up to 3 times per message on page/WA (channel privacy check, chatbot-reply templates, engine keywordCrisis).
- WhatsApp is async via SQS and non-streaming; page and preview are synchronous SSE (`/agent/run/stream`).
- Leftover parallel path: `POST v1/whatsapp/preview/ask` (whatsapp/controller/whatsapp-admin.controller.ts:358 → whatsapp-admin.service.ts:586) calls `aiService.answerKnowledgeQuestion` directly — bypasses the engine, crisis check and output screen; no ally-web caller found (grep of ally-web/apps+libs empty) → dead-code candidate. Also two tool gateways: `v1/internal/agent` (chatbot/agent-tools) and `v1/internal/agent-gateway` (agent-gateway module, agent-gateway.controller.ts:23).

## 3. Duplicate paths

Caller counts are non-test `.ts` files that name the symbol (`grep -rl … | grep -vE 'spec|/test/'`). Paths are relative to `ally-be/src` unless they say `ally-ai/` or `ally-web/`.

### 3.1 Visitor answer engines: 1 live, 1 legacy fallback left, 0 shadow
| # | Engine | Files | Status / evidence |
|---|---|---|---|
| 1 | Engine orchestrator (gates → crisis → answer) | `chatbot/engine/chatbot-engine.service.ts` (4,036 lines, class at :586) + `chatbot/engine/agent-runtime-runner.service.ts` (878 lines) | Live. 12 files use `ChatbotEngineService`, among them `bot-page-public.service.ts`, `whatsapp-inbound.service.ts`, `handover.service.ts`, `run-basics.ts` and `age-check.ts`. |
| 2 | v2 agent graph in ally-ai | `ally-ai/app/core/agent_runtime/` (graph.py, runner.py, nodes/, tools/), route `ally-ai/app/api/v1/endpoints/agent_runtime.py:70` `/run` and `:198` `/run/stream` | Live. This is what answers visitors. |
| 3 | v1 knowledge answer | `ally-ai/app/api/v1/endpoints/knowledge_agent.py:74` `/answer`; ally-be `ai/service/ai.service.ts:847` `answerKnowledgeQuestion` and `:1516` `answerKnowledgeQuestionWithin` | **No longer on the visitor path.** `chatbot-engine.service.ts:570` says "one path for every channel, Q3-fast: no v1", and `:3112` says "never v1". `answerKnowledgeQuestionWithin` has **0 callers**, so it is dead. `answerKnowledgeQuestion` has 1 caller, `whatsapp/service/whatsapp-admin.service.ts:591` `previewAsk` (admin preview, `whatsapp-admin.controller.ts:371`). The comment at `ai.service.ts:996` ("the engine falls back to /knowledge-agent/answer") is out of date. |
| — | Shadow runs | — | None. `grep -i shadow` over `chatbot/` and `ally-ai/app/core/agent_runtime` finds nothing. The only shadow code in ally-ai is the PM agent's (`pm_agent`, `product_pm_agent`, `pm-agent/shadow/pm-agent-shadow.service.ts`), which is not Good Bots. |

### 3.2 Copilots and creation conversations: 4 paths
| # | Path | Files | Status |
|---|---|---|---|
| 1 | **Old Copilot orchestrator** | `assistant-copilot/service/assistant-copilot-orchestrator.service.ts` (1,267 lines), `-tools.service.ts` (3,230), `-actions.service.ts` (1,731), `-interview.service.ts` (581), `config/grouped-tools.ts`, `config/tool-registry.ts` | Fallback only. The switch is `MANAGER_ENABLED`, read in `copilot-core/copilot-core.constants.ts:25-29`. It is **on unless set to false/0/off**, and has been on since AF2 Stop 4 (23 Dec). It is picked in `assistant-copilot/controller/assistant-copilot.controller.ts:204` (stream) and `:292` (answer card), and in `eval/service/copilot-eval-runner.service.ts:153`. |
| 2 | **New Copilot core (manager)** | ally-be `copilot-core/` (relay `relay/copilot-relay.service.ts`, gateway `gateway/copilot-gateway.service.ts`, skills `skills/`), ally-ai `app/core/copilot_graph/` (graph, planner, `tool_catalogue.py` 1,168 lines) and `api/v1/endpoints/copilot.py` | Live by default. |
| 3 | Onboarding conversation ("builder step") | `bot-draft/service/bot-draft-session.service.ts` → ally-ai `app/core/builder/` (`/api/v1/builder/step/stream`, `/extract`) | Live. The admin route `/assistants/new` (`RouteLayout.tsx:1342`) loads `pages/Onboarding/useBotDraftSession.ts:207` → `POST v1/bot-drafts/:id/messages/stream`. |
| 4 | Edit-by-sentence / home change | `bot-draft/home/change.service.ts`, `bot-draft/service/draft-change.service.ts` → `/api/v1/builder/change` (`proposeChange`, which Debrief also uses) | Live. |

The old path still has live ties even with the manager on:
- `assistant-copilot-interview.controller.ts:64,93` and `assistant-copilot-status.controller.ts:35` call `orchestrator.enabled()`, which reads the `assistantCopilot` setting (`orchestrator.service.ts:292-297`). The orchestrator can't be removed until `enabled()` moves.
- `copilot-core` uses the old module's `ReadinessService` and `setupAnswers`.

The `bot-draft/copilot/copilot.service.ts` file is **not** a Copilot. It is the onboarding site crawl queue; only the name is misleading.

### 3.3 Tool registries: 6
1. Visitor agent tools, ally-be side: `chatbot/agent-tools/tools.ts` (69 lines), used by `chatbot.module.ts`, `chatbot-settings.service.ts` and `agent-runtime-runner.service.ts`.
2. Visitor agent tools, ally-ai side: `ally-ai/app/core/agent_runtime/tools/` (hand_over, lists, search_knowledge, send_media, send_source_file, confirmed, gateway). The same set is described twice, once per language.
3. Old Copilot registry: `assistant-copilot/config/tool-registry.ts` (186 lines, MESH4). It has no non-test importer except `assistant-copilot/models/copilot-models.tools.ts`.
4. Old Copilot grouped tools: `assistant-copilot/config/grouped-tools.ts` (230 lines), used by `assistant-copilot-tools.service.ts`, `util/assistant-copilot-turn.util.ts` and `evals/ox1-copilot-score.ts`.
5. New core catalogue: `ally-ai/app/core/copilot_graph/tool_catalogue.py` (1,168 lines).
6. New core ally-be side: `copilot-core/gateway/copilot-gateway.service.ts` (tool allow-list, e.g. `get_readiness` at :137), `copilot-part-tools.ts` and `gateway/screen-tools/`.

### 3.4 Readiness / quality checks: 5
1. Go-live gate: `chatbot/safety/go-live-gate.ts` (`evaluateGoLive` :251) + `go-live-gate.service.ts` + `go-live.controller.ts`, behind switch `goLiveGate`.
2. Home readiness: `bot-draft/home/readiness/readiness.ts` (`ReadinessService`). Both Copilots read it (`assistant-copilot.module.ts:14`, `copilot-gateway.service.ts:59`).
3. Checkup: `bot-draft/checkup/` (`checkup-gate.ts:33` `checkupGate`, `checkup.service.ts`, `draft-checkup.service.ts`, `crisis-suite.service.ts`) + ally-ai `app/core/checkup/` (`/api/v1/checkup/questions`, `/grade`).
4. Scorecard: `bot-draft/scorecard/` (`scorecard.service.ts`, `success-measure.service.ts`).
5. Copilot Check mode: `assistant-copilot/check/check.ts` + `check-reader.service.ts`.

### 3.5 Language pickers: at least 8 overlapping "which language" helpers
Numbers in brackets are non-test caller files.
- `chatbot/engine/reply-language.ts`: `replyLanguageOf` (19), `messageLanguageOf` (7), `fixedLanguageOf`, `buttonLanguageOf`, `languageSource`.
- `chatbot/languages/reply-language-for.ts`: `replyLanguageFor` (3), a second function with nearly the same name.
- `chatbot/languages/turn-language.ts`: `turnLanguage` (3), `fixedTextLanguage`.
- `chatbot/languages/picker/pick-language.ts`: `pickLanguage` (2).
- `chatbot/languages/language-choice.ts`: `languageChoiceOf` (3).
- `chatbot/engine/chatbot-engine.service.ts:348,360`: `turnFixedLanguage`, `crisisLanguageOf` (1).
- Per-feature pickers:
  - `age-check.ts:269` `ageCheckLanguage`
  - `exact-answer.ts:182` `exactAnswerLanguage`
  - `handover.ts:448` `handoverLanguageOf`
  - `follow-ups.ts:42` `followUpLanguageOf`
  - `risk-replies.ts:409` `riskLanguageOf`
  - `bot-page-public.service.ts:2345` `pageLanguageOf`
  - `action-parts.service.ts:574` `inChatLanguage`
  - `media-fit.ts:25` `guessLanguage`
  - `session.service.ts:1501` `differentLanguage`
- ally-ai: `app/utils/language_detector.py:103` `detect_languages`, and Copilot `relanguage` (`api/v1/endpoints/copilot.py:143`).

### 3.6 Permission checks: 5 layers
1. `ChatbotAccessService` (65 files): the main per-bot role check.
2. `chatbot/access/`: `chatbot-member.guard.ts` (`ChatbotMemberGuard`, 5), `chatbot-role.decorator.ts`, `chatbot-roles.ts` (`ChatbotRole`, 34), and `permission/permission.service.ts` + `action-catalogue.ts`.
3. Staff access: `chatbot/staff/chatbot-staff-access.service.ts` (4), `staff-access-matrix.ts`, `run-mode/run-mode-staff.service.ts` (3), and the staff guard behind switch `staffGuard`.
4. Copilot-only: `assistant-copilot/service/assistant-copilot-access.service.ts` (`AssistantCopilotAccessService`, 11).
5. Page access: `bot-page/bot-page-access.service.ts`, `care-team/care-team-access.ts`, and sharing `chatbot/sharing/chatbot-sharing.service.ts` (5).

### 3.7 Inbound gateways
Machine gateways from ally-ai back to ally-be: 3, each with its own token.
- `chatbot/agent-tools/agent-gateway.controller.ts:23` `v1/internal/agent`: visitor-agent tools.
- `agent-gateway/agent-gateway.controller.ts:23` `v1/internal/agent-gateway`: shared, for Strategy and other agents. Its doc comment (:19) says it is separate from the chatbot's.
- `copilot-core/gateway/copilot-gateway.controller.ts:19` `v1/internal/copilot`: the new Copilot core.

Two files are named `agent-gateway.service.ts`, and the token services differ: `agent-run-token.service.ts`, `agent-gateway-token.service.ts` and `copilot-run-token.service.ts`.

Visitor channels in:
- **Chat page:** `bot-page/bot-page-public.controller.ts:35` `v1/public/bots`.
- **Bubble:** `bot-page/widget-public.controller.ts:15` `v1/public/widget`, and custom domains at `bot-page-domain.controller.ts:121` `v1/public/bot-domains`.
- **WhatsApp:** 3 webhook entries in `whatsapp/controller/whatsapp-webhook.controller.ts`:
  - `POST /` at :131 (shared Meta)
  - `POST /:webhookKey` at :202 (per number)
  - `POST gupshup/:webhookKey` at :269

  The provider router is `whatsapp/provider/whatsapp-provider.router.ts` (Meta + Gupshup).
- **Connector registry** for future channels: `chatbot/connector/connector-registry.ts`, `chatbot/controller/connector.controller.ts`.

## 4. Dead-code candidates

| Candidate | Evidence | Verdict |
|---|---|---|
| **Old Copilot orchestrator** (`assistant-copilot/service/assistant-copilot-orchestrator.service.ts` + `-tools` + `-actions` + `-interview`, about 6.8k lines, plus `config/grouped-tools.ts`, `config/tool-registry.ts`) | Runs only when `MANAGER_ENABLED` is false (`copilot-core.constants.ts:25-29`; default on since 23 Dec). The comment at :3-4 says it is "kept for that until a fix pass removes it". Still referenced: `orchestrator.enabled()` in the interview and status controllers, the eval sandbox (`eval/sandbox/copilot-eval-sandbox.factory.ts:208`), and `ReadinessService` / `setupAnswers` shared with the new core. | Remove after one stable week on the manager. First move `enabled()` and the eval sandbox off it. |
| **v1 knowledge answer** (`ai.service.ts:1516` `answerKnowledgeQuestionWithin`; its comments at :996 and :1507-1510) | 0 callers. The engine says "never v1" (`chatbot-engine.service.ts:570,3112`). | Dead; remove. `answerKnowledgeQuestion` + ally-ai `/knowledge-agent/answer` stay, used only by WhatsApp admin `previewAsk` (`whatsapp-admin.service.ts:591`). Either point the preview at `/agent/run` and drop v1, or keep it as a staff tool. Test fixtures still say "v1" (`whatsapp/service/test/whatsapp-inbound-agent.fixtures.ts:50`, `chatbot/engine/test/engine.fixtures.ts:55`). |
| `loadPromptOverrides(useAgent=false)` branch (`chatbot-engine.service.ts:3944-3955`) | The non-agent prompt set was only needed for v1. | Check the callers: if every call passes `true`, the branch is dead. |
| **Shadow runs** | `grep -i shadow` over `chatbot/` and `ally-ai/app/core/agent_runtime` finds nothing. | Already gone. |
| **MG1 leftovers** | 6 files mention MG1 outside tests. All are comments on the old Copilot: `assistant-copilot/config/grouped-tools.ts:5`, `assistant-copilot-tools.service.ts:489` ("the MG1 seam"), `assistant-copilot-before-after.service.ts:52`, and `ally-web/apps/ally-admin-dashboard/src/types/assistantCopilot.ts:89`. | No MG1 code paths of its own. They go away with the old Copilot. |
| **CR4 seats/plans/packages: entities and tables** | Entities `Plan`, `Seat`, `SeatType`, `Subscription`, `UsageCounter`, `SpendPeriod`, `TokenGrant`, `TokenBalance` in `billing/entity/{plan,seat,seat-type,subscription,usage-counter,spend-period,token-grant,token-balance}.entity.ts`. Outside their own files, each is referenced **only** in `billing/billing.module.ts` (forFeature). (`Subscription` also matches an unrelated word in `whatsapp-admin.service.ts`; `Plan` matches unrelated "plan" words.) `CHUNK-CR4-NOTES.md:112` lists them as "Kept, unread", together with `customer_activity` and `usage_counter_hits` (0 entity references), and `:171` says they can be dropped once nobody needs the history. CR4's route walk `billing/test/cr4-route-walk.spec.ts` proves the routes are gone. | Dead code. Remove the entities from the module, then drop the tables in a data migration (Stop 4). |
| CR4 `chatbots.settings.userLimits` | Still read in 7 places: `billing/service/limits.service.ts:178,365`, `ledger.service.ts:52,96`, `chatbot-settings.service.ts:467`, `cost-lock.service.ts:29`, `chatbot.type.ts:129`. | **Not dead**: the per-person cap still uses it, although the CR4 notes call it unread. Check before dropping. |
| CR4 `seat_renewal` alert label | Kept on purpose for old alerts (`CHUNK-CR4-NOTES.md:29`). | Keep until the old alerts age out. |
| **P1 parked public pages** | No Good Bots code tagged P1. The `P1` hits in Good Bots code are MD1's care-team rules (`bot-page-access.service.ts:166,182`, `care-team-access.ts:6,29`), which are live. The `LandingPages` admin page and `landing-page/` module are Learn/Track landing pages behind `FeatureToggleKey.LANDING_PAGES` (`authorization/constants/admin-feature-toggle.constants.ts:81`), not Good Bots. | Nothing to remove under P1. "Template landing pages (parked with P1)" (`chunk-ox1.md:163`) was never built. |
| **Dev-only admin screens** | `DevOnboarding`, `DevInbox`, `DevAssistantHome` load only when `import.meta.env.DEV` (`routes/RouteLayout.tsx:226-245`, routes :299-330). | Not shipped to production. Keep them as fixtures for Playwright, or move them under a test folder. |
| **Legacy redirects** | `LEGACY_STAFF_PATHS` (`RouteLayout.tsx:123-131`: billing models/costs/credits, safety packs, defaults, support → `/assistants-admin/...`), `InboxRedirect` (`/inbox`), `ChatbotsLegacyRedirect` (`/chatbots/*` → `/assistants`), and `DESIGN_SYSTEM_LEGACY`. `RouteLayout.tsx` mentions "legacy" 26 times. | Cheap to keep, since old emails and bookmarks link to them. Remove once the access logs show no hits. |
| **Unreferenced admin pages** | Every folder in `pages/` is imported by something: through `pages/index.ts` barrel re-exports, `RouteLayout.tsx`, or `AssistantsAdmin/panels/embedded.tsx`. A file-level scan of AssistantHome, AssistantsAdmin, WhatsAppBot, Onboarding, Templates and `components/assistant-*` found no orphan `.tsx`. | No orphan screens. The scan matched by file basename, so a file imported only by its own tests would still count as used. |
| Misleading name | `bot-draft/copilot/copilot.service.ts` is the onboarding crawl queue, not a Copilot. | Rename (low priority). |

## 5. Switches

The canonical list is `chatbot/safety/switch-catalogue.ts` (FX21, 348 lines). Names are in `chatbot/safety/switches.ts`, and the default rule is at `switch-catalogue.ts:333` (`envSwitchState`). Grepping ally-be for `*_ENABLED|*_DISABLED|*_PAUSED|*_DRY_RUN` finds 96 distinct names; the rows below are the ones that affect Good Bots.

Recommendation key:
- **KEEP**: a real kill switch. The asked-for set is routing off (all or one job), the emergency switch, the WhatsApp sending pause, designer and wisdom.
- **REMOVE**: always on, so the switch and its off branch can go once production confirms the value.
- **DECIDE**: opt-in that is still waiting on a launch.

| Name | Default | Where read | Recommend |
|---|---|---|---|
| `MODEL_ROUTER_ENABLED` | off | llm/router/model-router-settings.service.ts:96; ally-ai router.py:113 | KEEP (routing off for all) |
| Router job list (`jobsOn`, DB) | none | model-router-settings.service.ts:171-176 | KEEP (routing off for one job) |
| Emergency switch (`global_settings` row) | off | llm/router/model-router-admin.controller.ts:304 `PATCH emergency`; settings svc :122, :290 | KEEP |
| `MODEL_ROUTER__ENABLED` (ally-ai's own copy) | follows ally-be | ally-ai/app/core/llm/router.py:114 | REMOVE (second router switch; ally-be's ticket already carries `on`) |
| `whatsapp_bot.enabled` (DB settings row) | on | whatsapp/type/whatsapp-settings.type.ts:200; switch-states.service.ts:54 | KEEP (WhatsApp stop: drops everything, crisis included) |
| `ASSISTANT_OUTBOUND_ENABLED` | on | switches.ts:32 | KEEP (WhatsApp sending pause for reminders and follow-ups) |
| `ASSISTANT_CAMPAIGNS_ENABLED` | on | switches.ts:34 | KEEP (sending pause for campaigns); could merge with OUTBOUND |
| `MESH_DESIGNER_ENABLED` | off | switches.ts:198 | KEEP |
| `MESH_WISDOM_ENABLED` | off | switches.ts:204 | KEEP |
| `MANAGER_ENABLED` | on (since 23 Dec) | copilot-core/copilot-core.constants.ts:26; ally-ai copilot.py:1 | REMOVE after a burn-in, together with the old Copilot (§4) |
| `ASSISTANT_COPILOT_ENABLED` | **'false'** | config/config.service.ts:1313; assistant-copilot-orchestrator.service.ts:291 | REMOVE with the old Copilot. It is not in the catalogue. Check it is not gating the new path. |
| `AGENT_RUNTIME__ENABLED` (ally-ai) | on | ally-ai/app/api/v1/endpoints/agent_runtime.py:3 | REMOVE (there is no other engine; off means every visitor gets 404). Not in the catalogue. |
| `BUILDER__ENABLED` (ally-ai) | on | ally-ai/app/api/v1/endpoints/builder.py:3 | REMOVE (always on). Not in the catalogue. |
| `ASSISTANT_ALERT_SENDING_ENABLED` | on | switches.ts:10 | KEEP (an emergency mute for alerts; rows wait in the outbox) |
| `ASSISTANT_CRISIS_JOB_ENABLED` | on | switches.ts:12 | REMOVE (safety; should never be off) |
| `ASSISTANT_CRISIS_FAIL_CLOSED_ENABLED` | on | switches.ts:65 | REMOVE |
| `GOOD_BOTS_OUTPUT_SCREEN_ENABLED`, `GOOD_BOTS_PRACTICE_STEP_ENABLED` | on | switches.ts:83,90 | REMOVE |
| `ASSISTANT_GO_LIVE_GATE_ENABLED`, `ASSISTANT_GO_LIVE_OWNER_TEXT_CHECK_ENABLED`, `ASSISTANT_COPILOT_OWNER_TEXT_CHECK_ENABLED` | on | switches.ts:26,70,76 | REMOVE |
| `ASSISTANT_PACK_RELEASES_ENABLED`, `ASSISTANT_STAFF_VIEW_ENABLED`, `STAFF_DENY_GUARD_ENABLED`, `RESPONDER_AGREEMENT_ENFORCED`, `ASSISTANT_KNOWLEDGE_PII_REVIEW_ENABLED` | on | switches.ts:30,18,16,24; catalogue | REMOVE |
| `ASSISTANT_SESSIONS_ENABLED`, `ASSISTANT_SESSION_CRISIS_ENABLED`, `ASSISTANT_SESSION_RESULTS_ENABLED`, `ASSISTANT_SESSION_CHECKIN_ENABLED` | on | switches.ts:43-55 | REMOVE |
| `ASSISTANT_WA_SIGNIN_ENABLED` | on | switches.ts:36 | REMOVE |
| `ASSISTANT_RETENTION_SWEEP_ENABLED`, `ASSISTANT_MEMORY_CUTOVER_ENABLED`, `ASSISTANT_UNPUBLISH_BACKFILL_ENABLED`, `ASSISTANT_CRISIS_BACKFILL_ENABLED` (+`_DRY_RUN`) | on | switches.ts:14-28 | REMOVE the backfills once they have run in production; KEEP retention as a job stop |
| `ASSISTANT_MONITOR_ENABLED` (+7 `ASSISTANT_MONITOR_<CHECK>_ENABLED`) | on | catalogue; assistants-monitoring.service.ts | Collapse the 8 into 1 |
| `BOT_DRAFT_BLANK_CLEANUP_ENABLED` | on | bot-draft/blank/blank-chatbot.service.ts:29 | REMOVE. Not in the catalogue. |
| `assistant_credits` (enforcement, warningEmails; DB) | on | billing/constants/credits.constants.ts:91 | KEEP (money) |
| `ASSISTANT_CREDITS_BLOCK_ON_FEED_OFF` | prod only | billing/service/ledger.service.ts:2355 | KEEP (environment behaviour) |
| `ASSISTANT_RISK_POLICY_V2_ENABLED` | off | switches.ts (opt-in riskPolicyV2); ally-ai reads it too | DECIDE (RX1 condition 6) |
| `ASSISTANT_ALLY_SAFETY_INBOX_ENABLED`, `ASSISTANT_CARE_TEAM_ENABLED` | off | switches.ts:157,135 | DECIDE (waiting on legal or clinical sign-off) |
| `ASSISTANT_GUPSHUP_SETUP_ENABLED`, `ASSISTANT_GUPSHUP_OWN_SETUP_ENABLED` | off | switches.ts:123,129 | DECIDE |
| `ASSISTANT_SENTENCES_ENABLED`, `ASSISTANT_PROCEDURES_ENABLED` | off | switches.ts:142,144 | DECIDE (TE1 has waited since phase 1) |
| `PL1_PARTS_LAYOUT_ENABLED` | off | switches.ts (opt-in pl1PartsLayout) | DECIDE: after the mesh launch, REMOVE and delete the old left menu |
| `MESH_WALLET_ENABLED`, `MESH_RECIPE_ENABLED`, `MESH_COPILOT_MODELS_ENABLED`, `MESH_SHELF_ENABLED`, `MESH_HELPERS_ENABLED` | off | switches.ts:163-193 | Turn on at the mesh launch, then REMOVE. Five switches with dependencies between them is the biggest switch tangle. |
| FeatureToggleKey `WHATSAPP_BOT` ('whatsapp_bot', label "Good Bots") | per admin | authorization/constants/admin-feature-toggle.constants.ts:123,494 | KEEP (an access grant, not a switch). Note the name clash with the `whatsapp_bot` settings row. |
| FeatureToggleKey `KNOWLEDGE_BASE` | per admin | same file :125 | KEEP |

Production check for Shehbaz (do not run here):
```sql
-- env switches: on the ally-be host, run  env | grep -E '_ENABLED|_DISABLED|_DRY_RUN|_BLOCK_ON_FEED_OFF|RESPONDER_AGREEMENT' | sed 's/=.*KEY.*//'
SELECT name, value FROM global_settings
 WHERE name IN ('assistant_credits','whatsapp_bot','model_router','model_router_models');
```

## 6. Tables

Counts are exact `count(*)` values from local `ally_local`, read-only (179 tables, 51 of them with 0 rows). Every table with 0 rows was grepped for its name outside migrations and specs. **No Good Bots table has both 0 rows and no code reference**: the 16 that the first quoted-name grep missed are all read with raw SQL (`copilot-core/releases/*.ts`, `llm/wisdom/wisdom.service.ts`, `copilot-core/memory/copilot-memory.service.ts`, `whatsapp/outbound/uses/outbound-actions.service.ts`, `chatbot/languages/safety-translations.service.ts`, `bot-draft/service/bot-draft.service.ts` for `credit_paused_jobs`, `agent-gateway/*`). Rows marked **0** need the production check. Rows marked **CR4** are referenced only by their entity file and `billing/billing.module.ts` (see §4); locally `seats` still has 259 rows and `plans` 3.

- **Core bot**: assistant_sentences=107, **assistant_templates=0**, bot_drafts=347, bot_images=118, **chatbot_access_grants=0**, chatbot_audience=145, **chatbot_behaviour_diffs=0**, chatbot_documents=3474, **chatbot_domains=0**, chatbot_exact_answers=10, chatbot_invites=7, chatbot_members=369, chatbot_page_access=180, chatbot_pages=216, **chatbot_releases=0**, chatbot_staff_views=14, chatbot_template_installs=167, chatbots=355, connectors=16, widget_sites=1
- **Conversations and contacts**: chatbot_contact_identities=3033, chatbot_contacts=2809, chatbot_conversation_reads=154, chatbot_conversations=3814, chatbot_daily_stats=182, chatbot_media_sends=5, chatbot_media=3, chatbot_message_feedback=10, chatbot_messages=12252, chatbot_session_results=71, memory_consents=83, memory_entries=19, sentence_firings=506, tool_runs=2218
- **WhatsApp**: **outbound_actions=0**, wa_business_numbers=21, wa_campaign_recipients=6, wa_campaigns=3, wa_contacts=37, wa_conversations=39, wa_keyword_templates=725, wa_message_statuses=19, wa_message_templates=5, wa_messages=556, wa_number_setups=6, wa_outbound_sends=22, wa_phone_mappings=2, wa_unanswered_questions=531, whatsapp_rates=5
- **Collections and lists**: collection_constraints=664, collection_fields=2290, collection_records=1650, **collection_views=0**, collections=431, record_events=1491, record_links=293
- **Safety**: alert_outbox=7225, chatbot_checkup_cases=3939, chatbot_checkup_results=6715, chatbot_checkup_runs=503, chatbot_safety_state=73, responder_agreements=9, risk_case_reports=1, safety_pack_current=7, safety_pack_releases=7, **safety_translations=0**
- **Knowledge**: **kb_book_migrations=0**, **kb_book_regroups=0**, kb_change_events=125, kb_chapters=88, kb_document_chunks=186814, kb_document_tenants=8, kb_documents=3536, **kb_retrieval_judgments=0**, **kb_retrieval_passage_judgments=0**, kb_retrieval_passages=35122, kb_retrievals=8240
- **Copilot (old and new)**: **agent_code_questions=0**, **agent_gateway_calls=0**, assistant_change_events=489, **assistant_copilot_access_grants=0**, assistant_copilot_decision_notes=68, assistant_copilot_messages=568, assistant_copilot_sessions=107, assistant_copilot_visits=111, **copilot_eval_holdout_cases=0**, **copilot_eval_runs=0**, **copilot_eval_suites=0**, **copilot_memory_files=0**, **copilot_memory_revisions=0**, copilot_quotes=10, **copilot_schedule_runs=0**, **copilot_schedules=0**
- **Credits and billing**: billing_accounts=20, billing_audit=5424, billing_model_prices=39, billing_models=37, budget_split_spend=54, cap_spend=5308, chatbot_budgets=74, cost_alerts=9, cost_settings=1, credit_grants=34, **credit_paused_jobs=0**, credit_renewals=3, credit_reservations=9015, credit_warnings=45, end_person_identities=48, end_person_spend=148, end_persons=48, **fixed_costs=0**, spend_caps=1, usage_events=36648
- **CR4 (seats, plans, packages)**: plans=3 (CR4), seat_types=2 (CR4), seats=259 (CR4), spend_periods=9 (CR4), subscriptions=2 (CR4), token_balances=2 (CR4), token_grants=2 (CR4), usage_counter_hits=1422 (CR4), usage_counters=17 (CR4)
- **Mesh and router**: **account_model_keys=0**, chatbot_recipe_rehearsals=2, **chatbot_recipe_safety_checks=0**, chatbot_reread_jobs=4, llm_models=16, model_bench_runs=2, model_calls=4525, **model_public_benchmarks=0**, **model_router_default_history=0**, **model_wisdom_decisions=0**, **model_wisdom_proposals=0**, model_wisdom_scores=2, shelf_part_uses=4, shelf_part_versions=39, shelf_parts=39, shelf_suggestions=1
- **Neighbours, not Good Bots**: agent_config_override_audit=16, agent_config_overrides=16, **agent_cost_ledger=0**, **agent_delegation=0**, **agent_eval_cases=0**, **agent_eval_results=0**, **agent_eval_runs=0**, agent_eval_suites=3, **agent_evaluations=0**, agent_lesson_audit=14, agent_lessons=6, agent_release_audit=13, agent_releases=10, **agent_reviews=0**, **agent_shadow_reports=0**, **agent_synthetic_runs=0**, agent_test_cases=3, **agent_turn_traces=0**, **agent_turns=0**, lab_auto_evaluations=1, lab_eval_answers=3, lab_eval_questions=4, lab_evaluators=2, lab_question_set_questions=4, lab_question_sets=1, lab_run_assignments=2, lab_runs=2, lab_skills=2, lab_values=6, lab_variables=2, **plan_checks=0**, **plan_events=0**, **plan_notifications=0**, **plan_outcome_reviews=0**, **plan_spend_entries=0**, **plan_suggestions=0**, **session_events_translations=0**, session_events=3, **session_feedback_skill_links=0**, **staff_todo_subtasks=0**, **staff_todos=0**

Zero-row Good Bots tables to confirm in production: `account_model_keys`, `agent_code_questions`, `agent_gateway_calls`, `assistant_copilot_access_grants`, `assistant_templates`, `chatbot_access_grants`, `chatbot_behaviour_diffs`, `chatbot_domains`, `chatbot_recipe_safety_checks`, `chatbot_releases`, `collection_views`, `copilot_eval_holdout_cases`, `copilot_eval_runs`, `copilot_eval_suites`, `copilot_memory_files`, `copilot_memory_revisions`, `copilot_schedule_runs`, `copilot_schedules`, `credit_paused_jobs`, `fixed_costs`, `kb_book_migrations`, `kb_book_regroups`, `kb_retrieval_judgments`, `kb_retrieval_passage_judgments`, `model_public_benchmarks`, `model_router_default_history`, `model_wisdom_decisions`, `model_wisdom_proposals`, `outbound_actions`, `safety_translations`.

Production query (read-only; Shehbaz runs it, it was not run here). It gives exact counts for every candidate:
```sql
BEGIN READ ONLY;
SELECT t AS table_name,
       (xpath('/row/c/text()', query_to_xml(format('SELECT count(*) AS c FROM public.%I', t), false, true, '')))[1]::text::bigint AS rows
FROM unnest(ARRAY[
  'account_model_keys',
  'agent_code_questions',
  'agent_gateway_calls',
  'assistant_copilot_access_grants',
  'assistant_templates',
  'chatbot_access_grants',
  'chatbot_behaviour_diffs',
  'chatbot_domains',
  'chatbot_recipe_safety_checks',
  'chatbot_releases',
  'collection_views',
  'copilot_eval_holdout_cases',
  'copilot_eval_runs',
  'copilot_eval_suites',
  'copilot_memory_files',
  'copilot_memory_revisions',
  'copilot_schedule_runs',
  'copilot_schedules',
  'credit_paused_jobs',
  'fixed_costs',
  'kb_book_migrations',
  'kb_book_regroups',
  'kb_retrieval_judgments',
  'kb_retrieval_passage_judgments',
  'model_public_benchmarks',
  'model_router_default_history',
  'model_wisdom_decisions',
  'model_wisdom_proposals',
  'outbound_actions',
  'safety_translations',
  'plans',
  'seat_types',
  'seats',
  'spend_periods',
  'subscriptions',
  'token_balances',
  'token_grants',
  'usage_counter_hits',
  'usage_counters'
]) AS t
WHERE to_regclass('public.'||t) IS NOT NULL
ORDER BY rows, t;
ROLLBACK;
```
Each candidate is a 0-row local table or a CR4 table. Before dropping a table that shows rows, check its newest row by hand.

---

# Part 2: quality


Read-only. Repo at master `ad4b1db8a3`. Nothing edited, installed or pushed. Scratch outputs in
`/private/tmp/claude-501/s/425945391268/scratchpad/` (be-audit.json, web-audit.json, runs.json, routes.txt, cov/coverage-summary.json).

## 1. Vulnerabilities

`npm audit --omit=dev --json` (production deps only):

| App | critical | high | moderate | low | total |
|---|---|---|---|---|---|
| ally-be | 5 | 29 | 20 | 3 | 57 |
| ally-web | 2 | 50 | 14 | 3 | 69 |

Every finding reports `fixAvailable`. Some fixes may be semver-major (for example @nestjs/* at <=11.1.x, react-router 6 to 7, vite 6 and up).

**ally-be, critical:** `sanitize-html` <=2.18.1 (direct), `protobufjs` <=7.6.5, `proxy-addr` <=2.0.7, `websocket-driver` <=0.8.2, `cross-spawn` 7.0.0–7.1.0.
**ally-be, high, direct deps:** @nestjs/core, @nestjs/platform-express, @nestjs/microservices, @nestjs/config, @nestjs/swagger, axios, lodash, joi, mammoth, hume, @types/sanitize-html. Transitive highs include multer, body-parser, path-to-regexp, ws, socket.io-parser, engine.io, form-data, js-yaml, zod, @grpc/grpc-js, htmlparser2, @xmldom/xmldom.
Several of these are on the Good Bots path: sanitize-html/htmlparser2 and mammoth handle knowledge uploads, and multer/body-parser/path-to-regexp/ws/socket.io sit on the HTTP and SSE surface.

**ally-web, critical:** `vite` <=6.4.5 (direct; affects dev and build), `cross-spawn`.
**ally-web, high:** the whole `@tiptap/*` 3.22.4–3.30.4 family (about 28 packages), `dompurify` <=3.4.18 (direct), `react-router`/`react-router-dom` (direct), `axios` (direct), `puppeteer` (direct), `postcss`, `prosemirror-view`, `ws`, `zod`, `immutable`.

**Python:** `pip-audit` is not installed, so it was not run (installing it was out of scope). Pinned versions in `ally-ai/poetry.lock`:
fastapi 0.115.14, starlette 0.46.2, pydantic 2.11.7 / pydantic-core 2.33.2, openai 2.30.0, anthropic 0.121.0, google-genai 1.75.0,
langchain 1.4.3, langchain-core 1.6.5, langchain-openai 1.1.12, langchain-anthropic 1.7.4, langchain-google-genai 4.3.7,
langgraph 1.2.20, langgraph-checkpoint 4.3.1, langgraph-checkpoint-postgres 3.2.0, weaviate-client 4.16.9, uvicorn 0.34.3,
httpx 0.28.1, aiohttp 3.13.4, requests 2.33.1, urllib3 2.5.0, cryptography 46.0.6.
fastapi 0.115 / starlette 0.46 are well behind current. That is worth a pip-audit run in a throwaway venv.

## 2. CI (master, last 60 runs: 24 Dec 08:51 to 13:20 UTC)

| Workflow | runs | median | max | results |
|---|---|---|---|---|
| Tests (ally-be) | 4 | **16.2 m** | 19.3 m | 1 ok, 2 fail, 1 cancelled |
| Tests (ally-web) | 5 | 12.2 m | 12.3 m | 5 ok |
| Tests (ally-ai) | 1 | 3.8 m | | ok |
| Tests (ally-ai-learn) | 1 | 2.6 m | | ok |
| Production Release – Ally Backend | 5 | **31.8 m** | 35.0 m | 4 ok, 1 fail |
| Production Release – Frontends (both / admin / helpline) | 1 each | **37.1 / 25.5 / 19.8 m** | | ok |
| Docs guard | 8 | 0.5 m | | 7 ok, 1 fail |
| Dead code | 5 | 1.2 m | | ok |
| Secret scan, Changelog notify, Manual sync notify, Wiki publish | 9 / 9 / 9 / 1 | <0.6 m | | ok |

**Over 15 minutes:** Tests (ally-be) at a 16 m median, both production releases (backend about 32 m, frontends 20–37 m). ally-web tests are close at 12 m.

**Failures (none look flaky):**
- Tests (ally-be) `857900c1` and `7afc21cf`: the **Lint & format** step failed on a Prettier error (line 260 `'course reminder', 'due date', …` array). This is a real failure and was repeated on two commits. It went green at `b1772519` once the formatting was fixed.
- Tests (ally-be) `439966eb`: cancelled because it was superseded.
- Production Release – Ally Backend `b1772519`: "Tag must be in format be-v{x.y.z}". A wrong manual input; the re-run on the same SHA 2 minutes later passed.
- Docs guard `a500f1bb`: the `docs-paths` check failed (a documented path was missing). It was fixed in the next commit `723c50a2` ("Docs guard: … run log is on the laptop"). A real failure.
- The local baseline has one known flaky ally-be test: a rate-limit test (2 failures in `baseline-ally-be-jest.log`). It did not show up red on CI in this window.

## 3. Skipped tests

Baselines: ally-be jest **31,622 passed / 791 skipped / 2 failed** (88 skipped suites); ally-ai pytest **4,316 passed / 76 skipped**; ally-web vitest **14,695 passed, 1,043 files, 0 skipped reported**.

Static grep (skip, todo, xit/xdescribe, `@pytest.mark.skip`/`skipif`/`xfail`, `pytest.skip(`):

| App | skip sites | Nature |
|---|---|---|
| ally-be | 22 files with `describe.skip`/`it.skip` | Almost all are conditional: `const describePg = URL ? describe : describe.skip` (DB-gated). **94 files are DB-gated; 47 of them are Good Bots** (whatsapp/shared-store 6, billing 6, whatsapp/outbound 5, bot-draft/templates 5, chatbot/lists 3, bot-page 3, agent-tools 3, …). CI runs them in its `postgres-specs` job (test-ally-be.yml). This explains most of the 791 local skips. |
| ally-ai | 18 | Conditional: "ally-be not checked out beside ally-ai" (×9), client not importable (×5), env-gated `skipif` (×3), an open contract (×1). |
| ally-web | 64 hits / 5 files | Mostly Playwright e2e viewport gates; plus `CallSummarySidebar` and `SimulationSummarySidebar` unit tests in the helpline app. |
| ally-ai-learn | 5 | Conditional. |
| ally-mobile | 0 | |

**In Good Bots code:**
- `chatbot/safety/risk-set/risk-set-harness.spec.ts` (gated on `RISK_CASES`) and `chatbot/safety/risk/test/crisis-e2e.bench.spec.ts` (gated on E2E): crisis benches that only run on request.
- `whatsapp/shared-store/test/shared-store.pg.ts`: DB-gated.
- ally-ai `tests/core/test_crisis_timeout_contract.py` (×2) is **skipped unless ally-be is beside ally-ai**. In a standalone ally-ai CI checkout, the crisis timeout contract is not enforced. Worth confirming that the CI job checks out ally-be.
- `agent_runtime/test_checkpointer.py` uses `skipif` (needs Postgres).
- ally-web `e2e/assistantsAccess.e2e.ts`: a viewport gate only.

No unconditional `.skip`/`xit` was found in Good Bots unit code.

## 4. Coverage on core code (actual run, 58 s)

`NODE_OPTIONS=--max-old-space-size=8192 npx jest --testPathPatterns 'src/(chatbot/(safety|access|lists)|auth/guards|billing)/' --coverage --collectCoverageFrom=…` ran 72 suites (11 DB-gated suites skipped), 2,622 tests passed.

| Area | Lines | Branches |
|---|---|---|
| Crisis path `chatbot/safety` | **91.3 %** (1350/1478) | 77.5 % |
| Permissions `chatbot/access` | **91.5 %** | 73.1 % |
| Guards `auth/guards` | **97.5 %** | 86.1 % |
| Lists/bookings `chatbot/lists` | **29.5 %** (589/1997) | 20.0 % |
| Money `billing` (credits, ledger, wallet) | **43.1 %** (1384/3208) | 32.8 % |
| Total | 52.3 % | 42.1 % |

Caveats:
- Only specs inside these folders were run. Specs elsewhere that touch this code (for example chatbot/service crisis tests) would raise the numbers.
- The lists and billing specs are largely DB-gated (`*.pg.spec.ts`), so these local numbers understate what CI's postgres job exercises.

Even so, these are the weakest money and booking files when unit-only: `billing/service/ledger.service.ts` 16 % of 567 lines, `chatbot/lists/list-records.service.ts` 4.9 % of 510, `list-definitions.service.ts` 5.3 %, `list-owner.service.ts` 11.6 %, `billing-catalogue.service.ts` 6 %, `credit-tools.service.ts` 11 %, `budget-split.ts` 10 %, `credits-cutover.service.ts` 13 %. There is no separate bookings module: bookings are list records (`chatbot/lists`).

## 5. Security

**Auth model:** there is **no global guard**. No `APP_GUARD` or `useGlobalGuards` exists in ally-be. `@Public()` only matters to `JwtAuthGuard` when that guard is applied, and each controller must opt in with `@UseGuards` or a wrapper (`RequireFeatureToggle`, `AuthPermissions`, `ChatbotCan`, `Staff`, `DebriefAct`, …). Any route that forgets is open. That is a structural risk worth a lint rule or a global guard.

**Repo-wide heuristic scan** (`routes.txt`): 55 `@Public` routes, plus 36 routes with no guard decorator found. After checking by hand, the remainder are intentional: webhooks (WhatsApp ×5 with HMAC `X-Hub-Signature-256` that fails closed with no secret, LiveKit, Ozonetel, Slack interact), partner-SSO, health, favicon, handbook-public, helpline-public, context-library MCP (key checked in the service). One looks unintended: **`GET /v1/places/search`** (city search, fully unauthenticated, so it can run up quota or cost).

**Good Bots public routes (all intended):**
- `/v1/public/bots/:slug` (page, session, embed/probe GET+POST, wa/start, wa/status, otp/verify, intake, conversation, conversation/new, sign-out, me/forget-name, handover): visitor identified by an httpOnly cookie, with `BotPageGuardMiddleware` (origin allow-list, 16 KB body cap). A page that is off or still a draft answers 404.
- `/v1/public/bots/:slug/conversation/events` (SSE), `/messages/:id/feedback` and `/messages/stream` have **no `@Public()` marker but behave the same** (visitor cookie checked in the service). This is harmless today because no guard is global, but it is inconsistent: if a global guard is added, those three routes will break. Note it for whoever adds one.
- `/v1/public/widget/:slug`, `/frame-policy`, `/v1/public/bot-images/:slug/:file`, `/v1/public/bot-domains/check`, `/v1/public/assistant-invites/preview|accept` (token in the body).
- `/v1/internal/agent/tools/:name` (chatbot agent tool gateway) and `/v1/internal/agent-gateway/tools/:name`: `@Public` for the JWT guard, but they require `x-api-key` plus a per-run signed bearer token, checked in `AgentGatewayService`.

All other chatbot, inbox, lists, knowledge, care-team, red-team and staff controllers carry class- or route-level guards.

**Secrets in code:** a pattern grep over tracked files (OpenAI/Anthropic `sk-`, AWS `AKIA`, Google `AIza`, Slack `xox`, GitHub `ghp_`, PEM private keys, Meta `EAA`, Ally `clr_`/`pmk_`) found 22 files. **All are false positives or test fixtures:**
- `risk-assess…`/`ask-ally…` identifiers.
- PEM header strings in mobile-releases, marked `gitleaks:allow`.
- Fake keys in specs.
- base64 inside Lottie/game assets.

A Secret scan workflow runs on every master push (green).

**PII in logs (chatbot, whatsapp and bot-draft code; ally-ai agent_runtime):** no logger call was found that interpolates message text, phone numbers or emails.
- WhatsApp phone-mapping logs use ids and tenant ids only.
- The ally-ai `check/*` logs are fixed strings.
- `whatsapp-inbound.service.ts:982` logs an error `message` (an exception string, which could echo payload content; worth a look).
- `chatbot/basics/run-basics.ts:488` `console.log`s bot replies, but it is a developer eval script.
- `chatbot-reply.service.ts:153` logs an owner's template regex source (owner config, not end-user PII).

## 6. Docs drift

| | ARCHITECTURE.md | README.md | CONTRIBUTING.md | env example |
|---|---|---|---|---|
| root | **no** | yes | **no** | n/a |
| ally-be | no | yes | yes | `.env.example` (310 lines) |
| ally-ai | no | yes | yes | `env_sample` |
| ally-web | no | yes | yes | per app: `apps/*/.env.example` |
| ally-ai-learn | `docs/architecture.md` | yes | yes | `env_sample` |
| ally-mobile | no | yes | **no** | — |

Architecture lives in the external wiki (tech.helloally.ai) and in CLAUDE.md, not in the repo.

**ally-be `.env.example`:**
- `PUBLIC_API_BASE_URL` appears only as a **commented** line (271).
- `BOT_PAGE_BASE_URL`, `BOT_PAGE_VISITOR_SECRET`, `ASSISTANT_GUPSHUP_SETUP_ENABLED` and `WHATSAPP_CREDENTIALS_ENCRYPTION_KEY` are present.
- **158 env names read in code are missing from the example.** The Good Bots ones are: `AGENT_GATEWAY_SECRET`, `ASSISTANT_COPILOT_ENABLED`, `ASSISTANT_COPILOT_PROVIDER`, `ASSISTANT_RISK_POLICY_V2_ENABLED`, `ASSISTANT_SESSIONS_ENABLED`, `ASSISTANT_CREDITS_BLOCK_ON_FEED_OFF`, `ASSISTANT_GLOBAL_QUICK_REPLY_FALLBACK`, `ASSISTANT_ALLY_SAFETY_INBOX_ENABLED`, `ALLY_SAFETY_INBOX_EMAIL`, `ASSISTANT_CRISIS_BACKFILL_DRY_RUN`, `BOT_DRAFT_BLANK_CLEANUP_ENABLED`, `BOT_IMAGES_S3_BUCKET`, `BOT_PAGE_CHAT_URL`, `BOT_PAGE_DOMAIN_TARGET`, `MESH_WALLET_ENABLED`, `CREDIT_REQUEST_NOTIFY_EMAIL`, `SQS_WHATSAPP_INBOUND_QUEUE_URL`, `SQS_WHATSAPP_INBOUND_DLQ_URL`, `WHATSAPP_APP_SECRET`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_BUSINESS_ACCOUNT_ID`, `AGENT_TRACE_S3_BUCKET`.
  This is a heuristic diff: some names may be read through a config-service key rather than `process.env`.

**Startup env validation:**
- **ally-be: yes.** A Joi `validationSchema` (`src/config/env.validation.ts`, about 122 keys, 39 `.required()`) is wired in both `app.module.ts` and `config.module.ts`. `PUBLIC_API_BASE_URL` is `uri().optional()` and `BOT_PAGE_VISITOR_SECRET` is optional and may be empty. `WHATSAPP_APP_SECRET` and `AGENT_GATEWAY_SECRET` are not in the schema at all, so a missing secret only fails at request time (the webhook fails closed).
- **ally-ai: yes**, through pydantic `BaseSettings` (`app/core/config.py`).

## 7. Models near shutdown

The code itself notes (ally-ai `app/core/config.py:124,128,273`) that **gpt-4o-mini shuts down on 14 Jan 2027**, 3 weeks from now. The Good Bots crisis/safety path (whatsapp-crisis-classify, etc.) has already moved to gpt-6-luna / gpt-5.4-mini (FX21).

Raw references: gpt-4o-mini **330**, gpt-4o 78, gpt-4.1 50, gpt-4.1-mini 97, whisper-1 24, dall-e-3 13, tts-1 3, o1-mini 2, gpt-3.5-turbo 2, dall-e-2 2. Of the gpt-4o-mini references outside the registry and tests: ally-be 34 files, ally-ai-learn 14, ally-ai 5, ally-web 4.

**Registry (`ally-be/src/llm/constants/ai-task-registry.constants.ts`): 66 jobs still default to gpt-4o-mini.** 48 use the literal, and 18 use `ALLY_AI_DEFAULT = 'gpt-4o-mini-2024-07-18'`.
- **ai-learn (16), including 3 hot paths:** `agent-turn` (HOT; the platform's highest-volume call), `interim-reply` (HOT), `roleplay-lab-turn` (HOT), branching-instruction, branching-chat-summary, supervisor-note, guardrail-detector, binary-classifier-detector, helper-paraphrased-detector, behaviour-detection, report-counselor, report-evaluator, actor-evaluation, v2v-tester-reply, v2v-role-fidelity-judge, roleplay-lab-practice.
- **ally-ai through ALLY_AI_DEFAULT (18):** session-summary(+condense), scribe-note(+map-segment, speaker-roles, repair), dynamic-summary, helpline-final-summary, helpline-rolling-summary, nudge, scenario-evaluation(+language), supervisor-note-repair, counselor-analysis, content-enhance, user-identification, tag-positivity, diarization; plus strategy-agent-interpreter-graph.
- **ally-be (31):** coaching-chat, debrief-chat-summary, image-studio-compose/judge, strategy-agent-interpreter/target-sorter, feedback-improvement-skill-mapping, mobile-release-whats-new, handbook-distil/outline/change-grade, builder-discovery-plan, builder-rule-draft, builder-rule-match, course-copilot-journal/meta/researcher/summary/image-prompt, agent-builder-condense, agent-builder-revise-plan, roleplay-integrity-screen, context-library-critic/adjudicate/consolidate/enrich/rerank/citation-check/query-plan/gap-label/agent-curate.
- **Good Bots specifically:** `builder-rule-draft` and `builder-rule-match` (an admin makes a rule from an answer, and the rule editor previews it). The other Good Bots jobs (whatsapp-answer, whatsapp-agent-step, apply-safety-judge, onboarding-*, assistant-copilot-*) are already on gpt-5.4-mini or gpt-6-luna.

Other legacy models:
- `gpt-3.5-turbo` and `o1-mini` appear only in pricing tables (a billing migration and `llm-pricing.constants.ts`).
- `dall-e-2` is in `config.service.ts:918`.
- `tts-1` + `whisper-1` are in ally-ai `round_trip/service.py`. whisper-1 is also the registry default for voice-note-transcribe, roadmap-dictation and product-hub-dictation.
