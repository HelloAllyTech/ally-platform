# Good Bots architecture (as built, 24 Dec 2026)

How Good Bots works on master today, for someone new to the code. It describes what **is**, not the target. The target for crisis handling is `CRISIS-DESIGN.md`; the cleanup that will change this map is Step 2 of `STABILISE-V2.md`. The evidence (file and line for each claim) is in `ARCH2-AUDIT.md`. Update this file in the same commit as any change that moves a box.

## The pieces

| Piece | What it does for Good Bots | Where |
|---|---|---|
| **ally-be** (NestJS, Node 24) | Bots and their settings, the engine that answers every visitor message, the gates before it (limits, crisis), credits and costs, WhatsApp in and out, the Inbox and hand-over, the Copilot relay, the model router | `ally-be/src/chatbot/`, `whatsapp/`, `billing/`, `bot-draft/`, `copilot-core/`, `llm/` |
| **ally-ai** (FastAPI) | The agent runtime that writes answers (LangGraph), the crisis classifier, the Copilot graph, the onboarding builder, voice-note transcription, knowledge ingest | `ally-ai/app/core/agent_runtime/`, `copilot_graph/`, `voice_notes/`; endpoints in `ally-ai/app/api/v1/endpoints/` |
| **ally-web admin app** (React) | The builder screens (`/assistants`), Ally's Good Bots admin (`/assistants-admin`), the public chat page (`/chat/<id>`) and the website bubble loader | `ally-web/apps/ally-admin-dashboard/src/` |
| **Postgres** | Bots, conversations, messages, contacts, lists, credits ledger, model calls | ally-be migrations |
| **ally_agent_runtime** (Postgres) | ally-ai's LangGraph checkpoints. Never drop it | ally-ai |
| **Redis** | Limits, action tokens, Inbox events, crisis alert de-duplication, Copilot memory | key prefixes in `ARCH2-AUDIT.md` §1 |
| **Weaviate** | Knowledge chunks and agent memory (`KnowledgeChunk`, `KnowledgeChunkLarge`, `AgentMemory`) | `ally-ai/app/core/vector_db/constants.py` |
| **SQS** | WhatsApp inbound, knowledge ingest, model-usage feed to the credits ledger, Roleplay Lab runs | env `SQS_*_QUEUE_URL`, `LLM_USAGE__QUEUE_URL` |
| **Scheduler** | ~40 timed jobs (crisis alert timers, hand-back, WhatsApp sends and reminders, credit renewals, model checks) on one runner that takes a Postgres advisory lock per tick | `ally-be/src/scheduler/service/scheduled-task-runner.service.ts` |
| **Outside services** | OpenAI and OpenRouter (models), Sarvam with Whisper fallback (voice notes), Meta and Gupshup (WhatsApp), SES (email), Slack (staff alerts) | — |

## One visitor message, end to end

There are three channels. The **website bubble** is the chat page in an iframe (`widget/loader.ts`), so it follows the chat page path exactly.

**Chat page** `/chat/<id>`:
1. Origin guard → `POST v1/public/bots/:slug/messages/stream`.
2. `admit()`: is the page available and live, is the visitor signed in and allowed, is the message too long, page limits (IP, hourly, daily, intake, bot daily cap). If a limit would refuse, the crisis check runs first and lets a crisis through.
3. `respond()`: open the conversation, store the message, privacy replies, then the **engine**.
4. The reply streams back as server-sent events.

**WhatsApp**:
1. Webhook (Meta or Gupshup): check the signature, answer 200 at once, put the message on the inbound queue.
2. Consumer: find the bot and contact, opt-out and START/STOP, blocked contacts, limits (with the same crisis-at-gate check), merge quick fragments, then the **engine**.
3. Reply through the provider; buttons and lists where the channel allows.

**Try it / Copilot preview** calls the same engine with the builder's access checked first.

**The engine** (`chatbot/engine/chatbot-engine.service.ts`), the same for every channel:
1. Is the bot off or paused; money limits (credits, budgets, caps).
2. Hand-over requests.
3. **Crisis check**: a free keyword layer, then the classifier in ally-ai (`/knowledge-agent/crisis-check`). It runs alongside the answer, and a late verdict can still replace it.
4. Age gate.
5. Exact answers first; otherwise the agent run in ally-ai (`/agent/run`), which calls back into ally-be for tools (`v1/internal/agent/tools/:name`) and searches knowledge in Weaviate.
6. Output screen (harm list) for mental-health bots.
7. Hand-over follow-ups, then back to the channel.

Every model call is logged in `model_calls` and priced into the credits ledger through the usage queue.

## The Copilot

The builder's Copilot runs as a graph in ally-ai (`copilot_graph/`): it understands the request, plans tool calls, and **proposes** changes through ally-be (`v1/internal/copilot/propose/*`), which checks and applies them and returns a receipt. The old Copilot (`ally-be/src/assistant-copilot/`) is used only when `MANAGER_ENABLED=false`, and is due for removal.

## Switches

About 45 switches are listed in `ally-be/src/chatbot/safety/switch-catalogue.ts`. The ones meant to stay are kill switches: routing off (all or one job), the emergency switch, the WhatsApp sending pause, the designer and wisdom. The rest are due for removal (Step 2); the table is in `ARCH2-AUDIT.md`.

## Known structural gaps (being fixed in Stabilise)

- No single inbound gateway: the chat page and WhatsApp each gate separately, and some WhatsApp messages are dropped before the crisis check.
- Crisis state is stored on the conversation, not the person.
- Several things exist more than once: Copilot paths, tool lists, readiness checks, language pickers, permission checks, WhatsApp webhook entry points.

Each is an item in `STABILISE-BACKLOG.md`.
