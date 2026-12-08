# Agents v2 — context for Claude Code

Read this first, every session. It's the background you need to work on any chunk without the conversation it came from.

The product is called **Ally Good Bots** (since 8 Dec 2026); code, routes and tables still say assistant/chatbot. Word rules: `docs/good-bots-design/README.md`.

## What we're building

Ally already runs **AI Chatbots** (Stage 1): configurable bots that answer from knowledge-library documents over WhatsApp. The goal is a **generic agent workspace that any business can set up**, starting with clinics and mental-health practices. It takes the best of three products:

- **Wati Astra's ease.** An owner describes their business and gets a working WhatsApp agent in about 10 minutes.
- **Hermes Agent's memory and learning.** The agent remembers each person, keeps notes, reflects every night and improves.
- **Botpress's customisation.** Templates, abilities, rules and flows the owner can shape.

What makes it different: **everything the agent knows, does and learns is visible and needs the owner's say-so.** Memory is readable as files. Every reply has a "Why?". Every risky action has Do it / Ask me first / Never. Every lesson waits for approval.

## Stages

| Version | Status | What's in it |
|---|---|---|
| AI Chatbots (v1) | **Live** | Chatbots, WhatsApp connector, channel-agnostic engine in ally-be, knowledge answers in ally-ai, admin page at `/chatbots`. See `stage1-build.md`. |
| **v2** | **Building now**, in Stages 1–8 (`v2-chunks.md`). Stage 1, the POC, is built |  The agent engine, plus **seven generic building blocks** (Pages, Collections, People, Memory and history, Abilities, Channels and messages, Rules) that any bot is assembled from, and **templates** made of those blocks that anyone can install, customise, export and share. Also: memory you can read (profiles, the agent's notebook), conversation history and "Why?", rich and interactive messages, voice notes in and voice replies, team inbox, website widget, approvals, Never check and learning mode, owner manager mode on WhatsApp, onboarding, privacy controls. See `BUILDING-BLOCKS.md`. |
| v3 | Later | **Campaigns and routines** (broadcasts, announcements, the daily digest, campaign templates), **the visual flow builder**, **fully automatic learning**; connectors (calendars, payments, stores, CRMs, ticketing), MCP, any API as a tool, the public template gallery and skills store, forms and WhatsApp Flows, Slack and Teams. **Don't build any of this in v2.** |

## Documents in this folder, and which one wins

| File | What it is | Use it for |
|---|---|---|
| `CONTEXT.md` | This file | Background, decisions, glossary |
| `agents-v2-spec.md` | Product and experience spec for v2 | **The source of truth for scope and user experience.** What the owner sees and how it behaves |
| `BUILDING-BLOCKS.md` | The seven blocks every bot is made of, generated tools, and the template format | **The architecture every chunk from 4 on must fit.** If a feature doesn't fit a block, raise it; don't build industry-specific code |
| `SLICE-1.md` | The first end-to-end slice: website → agent-built, tested bot → shareable link; the onboarding experience and the four chunks | What's being built right now, and the experience bar for onboarding |
| `v2-chunks.md` | v2 split into chunks and stages, with rules for every chunk, release gates and what stays in v3 | Build order, and what "done" means per chunk |
| `chunk-NN.md` | The brief for the current chunk (finished briefs are in `archive/`) | **The current task.** Do only this |
| `three-stage-plan.md` | Earlier research and three-stage engineering plan | Engineering detail: graph nodes, state, `/agent/run` contract, gateway, data model, rollout, risks |
| `stage1-build.md` | How Stage 1 is built today | Real module names, tables, message flow, engine order |
| `CHUNK-NN-NOTES.md` | Written by you at the end of each chunk | What was built, how to test, open questions |

**When documents disagree:**

1. The current `chunk-NN.md` wins for the current task.
2. `agents-v2-spec.md` wins on scope and behaviour.
3. `three-stage-plan.md` wins on engineering detail only where the spec is silent.
4. The code wins over every document on facts about the existing system. Write down every mismatch in the notes file.

**v2 was split into stages on 8 Nov 2026** (v2.0 to v2.7; see Stages in `v2-chunks.md`). Light follow-ups (6F) and owner-approved learning (8L) moved into v2; campaigns, the visual flow builder and fully automatic learning stay in v3.

**v2 scope was revised on 6 Nov 2026:** only the scheduler, flows and the self-learning loop moved to v3; Collections, People relations, Memory as its own block, media and voice, rich messages, the team inbox and templates moved in. Where `agents-v2-spec.md` describes the moved features as v2, `v2-chunks.md` wins.

**Known differences in `three-stage-plan.md`:** its Stage 2 includes a form creator and an 8-step order. Both are superseded. **Forms are v3**, and the order is `v2-chunks.md`. Its `/agent/run` request shape is the **target** contract. Chunk 1 starts smaller (today's request plus `conversation_id`), and the contract grows toward the target in chunks 2–3.

## Architecture decisions (settled; don't revisit without asking)

- **ally-be goes first, unchanged.** Quick replies, access, kill switches, consent, STOP/START and crisis keywords run in ally-be before any AI call. The AI crisis check keeps running in parallel as a separate call.
- **One run path, no v1 (decided 18 Nov 2026, Q3-fast Part 0).** Every channel (bot page, bubble, WhatsApp, Try it, checkups) answers with the v2 agent; there is no runtime switch and no v1 fallback. A run that fails or runs out of time gets a fixed, honest reply in the person's language with the business's sourced contact. The crisis check never depended on v1. The v1 code stays unreachable from chatbots until R2/CL2 deletes it. (Before: the platform switch `agentRuntimeAllowed` and v1 as the fallback, chunk 3d.)
- **One LangGraph graph serves every bot.** What differs per bot is its settings (purpose, safety pack, documents, the owner's instructions), never the graph.
- **Thread id = conversation id.** The LangGraph Postgres checkpointer stores each run's state. That state feeds "Why?", approvals (`interrupt`) and resume.
- **Graph decides, ally-be executes.** ally-ai never writes to ally-be's database, never sends messages and never holds channel or third-party credentials. Tools call the ally-be gateway (`/internal/agent/context`, `/internal/agent/tools/:name`, `/internal/agent/contacts/:id/memory`) with a service secret plus a short-lived per-run `run_token` naming the bot, contact, conversation and allowed tools.
- **Idempotency everywhere.** Each tool call is keyed by run id plus step, and each send and scheduled job has a key. A retry never books or messages twice. ally-be's existing rule holds: throw only before sending, and after a send record failures and return.
- **Deterministic where it matters.** The decline gate and citation mapping stay in code.
- **Layered context files.** These are Markdown layers merged in order: `/platform/SAFETY.md` > `/org/ORG.md` > `/agent/AGENT.md` > `/roles/<role>.md` > `/contacts/<id>/USER.md`, plus `/scratch/`. Higher layers win, and safety only tightens. The agent writes only to the contact and scratch layers. Agent edits to higher layers arrive as proposals the owner approves.
- **Streaming only where the channel can show it.** Preview and the website widget stream (`step`, `token` and `final` events over SSE, relayed by ally-be). WhatsApp can't edit a sent message, so it gets a typing indicator and one complete reply. No streamed text reaches a person before the crisis check clears, and the `final` event is authoritative: if the run ends in a decline, crisis reply or blocked message, it replaces anything already streamed. Good bots with a safety pack (mental health, medical, pharmacy), and any turn the crisis check calls upset, stream no draft text at all: status lines and live steps only, then the checked `final` reply (TF1 round 2, 25 Nov), so a person never reads text the reply check withdraws. ally-ai never streams to a client directly.
- **Context is a virtual file tree, stored in the database.** The agent sees one tree of pages (`/org`, `/agent`, `/roles`, `/knowledge`, `/updates`, `/contacts`, `/scratch`) through gateway tools (`list`, `read`, `grep`, `search_knowledge`), and Collections through generated tools (`find_*`, `create_*`, `update_*`, `check_rules`), served by ally-be from versioned tables. Small layers are always loaded; everything else is read on demand from a short index (progressive disclosure), never pasted whole into the prompt. There's no real disk and no new dependency; the tools follow the same pattern as `search_knowledge`.
- **Everything is built from blocks.** Pages, Collections, People, Memory and history, Abilities, Channels and Rules are generic; a clinic, gym or HR bot is a template, never code. Collections replace separate "facts" and "records" tables: one engine with typed fields, constraints enforced in code, views and permissions. Agent tools for a collection are generated from its schema.
- **Facts stay in Collections, not in Markdown** (prices, hours, slots), so the same question always gets the same answer; writes go through constraints inside a transaction.
- **WhatsApp rules are enforced in ally-be at send time:** the 24-hour window and approved templates, quiet hours, and opt-out checked at send.
- **Prompts live in the Skills Store** (Manage Prompts). The `.txt` files only seed new environments. Never edit prompt text as part of a chunk. If a chunk needs a new prompt, add a new seed file and say so in the notes.
- **New business data lives in ally-be's Postgres** as normal migrations keyed by `chatbot_id`. Only LangGraph's checkpoint tables live on the ally-ai side, in their own schema.

## Glossary

| Term | Meaning |
|---|---|
| Owner | The business owner or admin who sets up and supervises the agent |
| Contact | A person who chats with the agent (customer, patient, staff) |
| Run | One pass of the graph for one incoming message or scheduled wake-up; has a `run_id` |
| Profile / USER.md | What the agent knows about one contact, with a source for every field |
| Notebook | The agent's own working notes about the business, visible to the owner |
| Ability | A built-in action (search knowledge, look up facts, remember, recall history, schedule, hand over, notify team, save/read files), each set to Do it, Ask me first or Never |
| Never list | Things the agent must never say or do; checked before every send |
| Lesson | A proposed improvement from the nightly reflection; the owner applies or rejects it |
| Flow | A repeatable background process (collect reviews, product updates, reminders) built from trigger, rules, steps and exit |
| Needs you | The owner's to-do list: approvals, handovers, failed sends, flow problems |
| Sandbox number | An Ally-owned WhatsApp number; join codes let anyone try a draft bot |
| Parity | v2 answers the way v1 does on the same questions before anything new is switched on |
| Checkup | A test question a bot must pass, with what a good answer must do (cite, decline, clarify, crisis only, must not say). Generated from documents, safety packs and real conversations; owners can edit them. The product name for evals |
| Scorecard | A bot's live performance with real people: answered with sources, declined, unanswered topics, thumbs up or down, response time, checkup pass rate |

## Always

- Work only on the current chunk. If you notice something for a later chunk, write it in the notes; don't build it.
- Read the real code before you design. Match each repo's existing conventions.
- Keep v1 behaviour and the existing tests unchanged. If an existing test fails, stop and report it.
- Don't upgrade existing dependencies without asking.
- Run tests and lint before saying anything is done. Commit after each milestone.
- End each chunk with `CHUNK-NN-NOTES.md`: code map, decisions, how to test, open questions.
