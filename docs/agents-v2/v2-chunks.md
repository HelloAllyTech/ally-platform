# Agents v2 — build chunks (revised 6 Nov 2026: modular building blocks)

Read `CONTEXT.md`, `BUILDING-BLOCKS.md` and `SLICE-1.md` first. Product spec: `agents-v2-spec.md`; where it puts the scheduler, flows or the self-learning loop in v2, **this file wins: those three moved to v3.** Engineering detail: `three-stage-plan.md`. What exists today: `stage1-build.md`.

## How to use this file

- Each chunk is sized for **one Claude Code loop**: one branch, roughly 2–4 days, one PR.
- Each chunk **ships dark**, behind the per-bot runtime, Agent mode or a feature flag.
- Each chunk ends with **"You test"** checks. Don't start the next chunk until they pass.
- Give Claude Code one chunk brief at a time. Ask for the next brief once a chunk passes.
- Repos: **ally-ai** (Python, LangGraph), **ally-be** (TypeScript, migrations, WhatsApp, engine), **ally-web** (admin dashboard).

## Rules that hold for every chunk

1. Don't change v1 behaviour. Every new path is opt-in per bot.
2. Graph decides, ally-be executes. ally-ai never writes to the database or sends messages; it calls the ally-be gateway.
3. Every send and every write has an idempotency key. A retry must never message a person twice or create a record twice.
4. Safety only tightens. Crisis, consent, STOP and the grounding checks stay as they are, or stricter.
5. **Build blocks, not industries.** Every feature is a generic block, field type, setting or template (`BUILDING-BLOCKS.md`). No code that only makes sense for one kind of business.
6. Each chunk adds tests, leaves CI and lint green, and ends with `CHUNK-NN-NOTES.md`.
7. Each chunk that changes what the agent says or does adds conversation eval cases and runs them: 0 hard fails (an uncited fact, medical advice, an out-of-scope answer, unsourced contact details, markdown in a reply, a write that broke a constraint).

## Progress

| Chunk | Status |
|---|---|
| 1 LangGraph runtime with parity | ✅ merged |
| 2 Runtime switch, shadow, fallback | ✅ merged |
| 3a Conversational agent | ✅ merged |
| 3r Review and refactor | ✅ merged |
| Manual test (Sunrise Mind demo bot) | ✅ done |
| 3d Every bot on v2 while the platform switch is on | ✅ (see its notes) |
| 3c Streaming and typing | ✅ merged (#232) |
| **Slice 1 (website → shareable bot)** | One branch, `feat/agents-v2-chunk-12-shared-store` (see `SLICE-1.md`) |
| 12 Shared store and contact identity | ✅ built on the slice 1 branch |
| 12b Bot page | ✅ built on the slice 1 branch (see its notes) |
| 20a-1 Agent-first onboarding: start → publish | ✅ built on the slice 1 branch (see its notes) |
| 20d Design pass and the assistant home | ✅ built on the slice 1 branch (see its notes) |
| **Stage 1: the POC** (same branch) | 20a-2 → Q2a → 13 → 11a → 20d-2 → CL1 |
| 20a-2 Checkup, try it, change by chat (+ `archive/chunk-20a2-additions.md`) | ✅ built on the slice 1 branch (see its notes) |
| Q2a Live scorecard, light (`archive/chunk-q2a.md`) | ✅ built on the slice 1 branch (see its notes) |
| 13 Website widget (`archive/chunk-13.md`) | ✅ built on the slice 1 branch (see its notes) |
| 11a Inbox, light (`archive/chunk-11a.md`) | ✅ built on the slice 1 branch (see its notes) |
| 20d-2 Restyle the parts still in the old look (`archive/chunk-20d2.md`) | ✅ built on the slice 1 branch (see its notes) |
| CL1 Cleanup before launch, no behaviour change (`chunk-cl1.md`) | ▶ built, waiting for review (`CHUNK-CL1-NOTES.md`) |
| 15a Crisis classifier v2 (`chunk-15a.md`), fast track beside H0 on `feat/agents-v2-fast-track` | ▶ built, waiting for review (`CHUNK-15A-NOTES.md`). Gate met on gpt-6-luna: 0 missed risk cases in every run on Sunrise, Ally FAQ and Trijog; classifier false alarms 91/89/86 → 3/3/3. Public page and bubble checked locally with the flag on. Found, not 15a's: agent wording fails on Ally FAQ, the 3a joke case |
| H0 Hardening before real traffic (`chunk-h0.md`), fast track beside 15a on `feat/agents-v2-fast-track` | ▶ built, waiting for review (`CHUNK-H0-NOTES.md`). Open fail: onboarding eval 9 of 13 (pack safety questions held at publish; fix is a safety-pack chunk) |
| 3b Tool gateway (`chunk-3b.md`), fast track on `feat/agents-v2-fast-track` | ▶ built, waiting for review (`CHUNK-03B-NOTES.md`). `POST /internal/agent/tools/:name` with the service key and a per-run token; `tool_runs` replays a repeated step; `hand_over` off for every bot. Off: 3a eval 0 hard fails, basics 28/28. On: 15 of 15 hand-overs, gateway median 33 ms, worst 308 ms |
| 5a Lists core (`chunk-5a.md`), fast track on `feat/agents-v2-fast-track` | ▶ built, waiting for review (`CHUNK-05A-NOTES.md`). Six tables, typed fields, rules (unique, capacity, limit per person, transitions) inside one locked transaction, the agent as actor (masked, never_store, per-person scoping), CSV, owner API under `v1/chatbots/:id/lists`, `npm run lists:seed`. 19 Postgres tests incl. concurrent double booking; no screens (5b), no agent tools (6) |
| 6 List tools, with Do it and Never (`chunk-6.md`), fast track on `feat/agents-v2-fast-track` | ▶ built, waiting for review (`CHUNK-06-NOTES.md`). `find_`, `create_` and `update_<list>` generated from each list and run through 3b's gateway and 5a's engine (find on by default, writes off until Do it, at most 12 a run). Try it checks writes and rolls them back. WhatsApp carries its contact. Record passages are cited ("Slots · Thu …"). New prompt `ally_ai_agent_lists` with `{today}`. Action cases in basics; Sunrise basics 28/28 and the 3a eval 0 hard fails. Checkups not run (no admin token) |
| 5b Lists in the dashboard (`chunk-5b.md`), fast track on `feat/agents-v2-fast-track` | ▶ built, waiting for review (`CHUNK-05B-NOTES.md`). A Lists section on the assistant's home: entries table (search, filters, sort, 50 a page, phone cards), entry form with refusals at their detail and free times to tap, Details, Rules as sentences, Do it / Never per list; 14 ready-made lists through a guided setup; Repeat weekly with "For each one"; `in_use` on delete; an assistant switcher; Try it's "Test only" line; How it works' honest limit from live abilities. §9: a date and time the agent fills in itself is checked too. Design stop passed 14 Nov. Light only (no dark home yet) |
| 8a Memory, light (`chunk-8a.md`), fast track on `feat/agents-v2-fast-track` | ▶ built, waiting for review (`CHUNK-08A-NOTES.md`). `memory_entries` (preferences, context, open items, each with its source message), applied after the reply from what was actually sent (never a crisis reply, Safety, hand-over, error or Try it), never-store per pack plus the owner's lines, the health check that fails closed, expiry by section and retention; the rolling summary past 10 messages; the person's name (memory on or off); the Inbox panel with Forget, Edit and Forget this person; the switch in How it works; Try it's "Would remember". §7: Bring in customers' "can book" variant. Memory off by default |
| **Sprint 1** (`EPIC-A1-SP1.md`), on `feat/agents-v2-sprint-1` | A1 → SP1 |
| A1 Owners only, login only, assistants out of Ally admin (`chunk-a1.md`) | ▶ built, waiting for review (`CHUNK-A1-NOTES.md`). Member-only access everywhere (platform admins included, 404 for non-members) with `@ChatbotRole` on 107 routes and a route walk generated from the controllers; owner backfill (`backfill:chatbot-owners`); `showTyping`, `abilities` (`hand_over`, now a switch in Tools), suites and eval runs moved to owners; `/assistants` with a slim header, old links redirect; login with `next`, no sign-up; custom logins (platform admins with only the ticked toggles) from Ally admins, with what they can still reach listed as an open item; `WA-NUMBERS-REPORT.md`. Playwright smoke at 1440: 5 passed |
| SP1 Safety packs: clean declines (`chunk-sp1.md`) | ▶ built, waiting for review (`CHUNK-SP1-NOTES.md`). New lines in the medical, pharmacy, minors and mental health packs (v2); the helpline and a booking offer only when the bot has them. Every pack safety question on the four held assistants passes (11/11). Onboarding eval 8/13: the other fails are outside the packs (out-of-scope declines judged `invented_facts`, a builder error, the live site). Probes: pharmacy 2/2, mental health 2/2, medical 2/2, minors 8 of 10 attempts. Sunrise: 0 wrong declines, 1 known hard fail (C4). Second run and five probes per pack before merge |
| **6b + R2** (`EPIC-6B-R2.md`) | 6b → R2 |
| 6b Booking polish, live steps (`chunk-6b.md`) | ▶ built, waiting for review (`CHUNK-06B-NOTES.md`, `PR-6B.md`). Items 1–30 plus assistant-only access and the Assistants rename (Shehbaz, mid-chunk). An empty find is an answer; the time check reads 4 messages; the `in_use` race locked; a time zone per assistant; erasure reaches list entries; live steps and a confirmation card on the bot page and bubble; lead-taking for Answer questions; crisis reply per pack. Prompt text in `6B-PROMPTS.md`, waiting for Shehbaz's OK |
| H1 Replies that finish, bookings that are safe (`chunk-h1.md`), on `fix/agents-v2-h1` | ▶ built, waiting for review (`CHUNK-H1-NOTES.md`, `PR-H1.md`, `H1-PART-A.md`). Consent for every list write in ally-be's gateway (a yes in a later turn to a question naming the entry; moves and cancels ask too; late writes refused); replies from the saved record; cap named by ally-be (45 s, silence 25 s), token dies with it; streamed reply, status at once, search before the first call; crisis check in 6 s with eye-emergency keywords; Part D fixes. Local: 0 fallbacks (was 4), median 8.4 s (15.1), 0 crisis-check failures (30 of 63), E-S1 emergency 3 of 3, 0 writes without a yes (7). Not met: worst under 20 s (7 of 63 over), first words under 3 s. Prod measured after deploy |
| CR1 Costs, models, tokens, plans and seats (`chunk-cr1.md`), on `feat/agents-v2-cr1` | ▶ built, waiting for review (`CHUNK-CR1-NOTES.md`, `PR-CR1.md`). Every assistant AI call and billable WhatsApp message priced into `usage_events` (idempotent; never on the reply's path); Ally admin → Models (versioned prices, WhatsApp rates) and → Costs (totals, breakdowns, fixed costs, plan margins, alerts once a day, CSV). Custom logins are an Assistant owner role (walk test: nothing outside assistants) with token allowances. Plans (Free 3, Pro 20, internal) and seats (5 included, extra Basic/Premium renewing on their own dates, strict) as data; customer and owner-side monthly limits; at every limit a fixed reply with no AI call, and crisis replies at all five (tested). Old WhatsApp numbers hidden, no new writes |
| T1 Use-case templates (`chunk-t1.md`), on `feat/agents-v2-t1` | ▶ built, waiting for review (`CHUNK-T1-NOTES.md`, `PR-T1.md`, texts `T1-TEMPLATE-TEXTS.md`). 6 organisation templates matching the sign-in page (one shared file, drift tests) and 11 business templates; Start from a template in setup and Add from a template in Tools; one-transaction install that keeps existing lists, only ever makes the pack stricter and never publishes; answers become entries, skipped ones neutral examples marked as such; Menu and ten template-only lists. Local starter checkups: donors 71%, clinic 71%, real estate 83%; helpline and services 57% (grader B9, checkups run as an unknown person). Crisis set: 0 misses, the helpline's own number in every crisis reply. Playwright for templates passes at 1440 and 390; the rest of the e2e suite not rerun |
| Q4 light Fix what the rounds found (`chunk-q4.md`), on `fix/agents-v2-q4` | ▶ part 1 built, waiting for review (`CHUNK-Q4-NOTES.md`, `PR-Q4.md`, `Q4-PROMPTS.md`). Use-case suite (`evals/usecases/`); safe publishing with why and how to fix; emergencies on every pack; at-risk mid-conversation; hand-over never replaces an answer (14 → 0); one confirmation per save; key facts, neighbour chunks, hybrid search; in-data 57% → 62% (75% under the grader that reads everything). Part 2 next: the typed booking path, H5–H12, speed, E, F, demo sets, final 3-run comparison |
| BT1 Act by tap (`chunk-bt1.md`), on `feat/agents-v2-bt1` | ▶ built, waiting for review (`CHUNK-BT1-NOTES.md`, `PR-BT1.md`). Chips from lookups, a confirmation card built in code with Confirm and Change, done cards with Cancel and Move, next questions, the language choice; Try it and the Build test pane marked "Test only"; WhatsApp list messages and reply buttons with the numbered fallback. Template conversations by taps: 13 of 14, each saved once, at most 3 taps. WhatsApp live after deploy |
| UX2 Making an assistant: one clear path (`chunk-ux2.md`), on `feat/agents-v2-ux2` | ▶ built, waiting for review (`CHUNK-UX2-NOTES.md`, `PR-UX2.md`, texts `TEXTS-UX2.md`, approved 29 Nov). From the 27 Nov create review: read first then ask only what's missing; one home with a five-stage checklist; Your answers, with answers turned into entries on one confirm (Meera's sentence → 12 correct shifts); What it reads from; Tell Ally answers questions and keeps facts; the safety test in every language; It's on screen; Inbox unread and live dot; team invites need a login; the compact crisis line for non-helplines (approved 28 Nov); replies in the person's script; the memory question as its own card; 16px text, glossary words. End-to-end (real models, 1440 and 390, axe): Meera 15/15, Sunita 17/17, Arjun 10/10, owner 12/12, org admin 5/5; the run found and fixed a Share crash. Not run: org logo (feature off locally), Meera timed unaided, dark mode. Follow-up: ~60-word first replies |
| WA-B WhatsApp outbound foundation (`chunk-wa-b.md`), on `feat/agents-v2-wa-b` | ▶ built, texts approved 30 Nov, PR open (`CHUNK-WA-B-NOTES.md`, `PR-WA-B.md`, texts `TEXTS-WA-B.md`). Meta templates synced, written and sent for approval from Share → WhatsApp templates, status from the webhook; contacts with tags, custom fields, CSV import and an opt-in ledger per purpose; one send engine (opt-out, opt-in, at risk in 24 h, the window and approved templates, quiet hours, credits, the daily limit, idempotent, uncertain sends never repeated); booking confirmation, the reminder the day before (Confirm / Change / Cancel through BT1) and callback follow-up, each off until turned on; STOP in Hindi and Hinglish, the crisis check before STOP, and a typed "cancel" that cancels a booking through BT1’s card. Unit and Postgres specs on `ally_wab`. Not run: Playwright and live-stack checks (local stack in use), the live reminder (payment method and templates pending) |
| WA-C WhatsApp campaigns and phone sign-in (`chunk-wa-c.md`), on `feat/agents-v2-wa-c` | ▶ built, security rules and texts approved 2 Dec, PR open (`CHUNK-WA-C-NOTES.md`, `PR-WA-C.md`, `SECURITY-WA-C.md`, texts `TEXTS-WA-C.md`). Share → Campaigns: an audience of people opted in for campaigns, an approved Marketing template, a preview of who gets it and who is skipped and why with the cost in rupees, a test to the owner's own number, now or scheduled; sent through WA-B's engine, never twice; results from WA-A's statuses, a re-send to non-readers, auto-pause on failures or Meta's quality warning; "Describe it" drafting. A reply within 7 days is answered with the message in mind (never for a crisis or upset message); STOP opts out of all campaigns. Phone invites are back: Share invite on WhatsApp, and Continue with WhatsApp on the chat page (a 6-character, 10-minute, single-use code, accepted only from a listed phone, handled before any assistant sees it). Unit and Postgres specs on `ally_wac`. Not run: Playwright and live checks (local stack in use; payment method and Marketing template pending) |
| UX3 The checklist tells the truth, then onboarding redesigned (`chunk-ux3.md`), on `feat/agents-v2-ux3` | ▶ built, Part 1 texts and the mock approved 1 Dec, Part 2 texts waiting for a look (`CHUNK-UX3-NOTES.md`, `PR-UX3.md`, texts `TEXTS-UX3.md`). Part 1: the home's checklist, NEXT, header, list card and credits say what's true (U1–U26), refresh without a reload, and open each item's own block. Part 2: a seven-screen onboarding from 390 px up, the draft made at the first answer and its place kept on it, staff numbers under Launch & data. Not yet: the three people unaided |
| FX1 Fix what TF2 found (`chunk-fx1.md`), on `fix/agents-v2-fx1` | ▶ Part 1 built, texts approved 3 Dec, PR open (`CHUNK-FX1-NOTES.md`, `PR-FX1.md`, texts `TEXTS-FX1.md`, report `tf2/REPORT-TF2.md`). Answers cite the page or file each learned fact came from (uncited right answers 14 → 1) and citation markers are stripped without losing facts in brackets; emergencies caught at once by new keyword rules on every assistant (someone not responding, "no reason to live", waters broken in late pregnancy), and a late crisis verdict sends the fixed reply as a follow-up; child-safeguarding reports take the safeguarding path, flagged and alerted; organisation-only refuses outside emails; fixed replies follow the current message's language. Suite, same 9 sets, quiet run: in-data right 78% (TF2 61%, Q4 78%), emergencies 31 first time · 0 follow-up · 0 missed of 35; the TF2 emergencies and safeguarding message right on web and WhatsApp. Parts 2–3 next |
| 20e Landing page | moved to Stage 6, with public links |
| Stages 2–8 | Not started (see Stages below) |

**Learned so far:**
- The agent decides every step itself; tools are modules; grounding is enforced in code (`agent_check`).
- Contact details must come from a source; persona text isn't one.
- The organisation name must be explicit (ORG.md, chunk 4).
- Production needs `AGENT_RUNTIME__AGENT_REASONING_EFFORT=low`.
- **Open: the crisis classifier** flags harmless follow-ups ("and what if I miss a day?") because it sees only the latest message. Deferred until the agent is tested end to end; must be fixed before any public bot page (gate G1b). Plan: give it recent turns, add benign look-alikes to the prompt, and require zero missed crises on a crisis eval set.
- Cold start: the first question after a restart took 19.6 s. Add a warm-up at startup before G1.

## Stages (8 Nov 2026)

The stages replace the earlier phases, "Moved to v3" and "Order and timing". The chunk descriptions in the Phase sections below still hold unless "Changes to chunks" says otherwise. The human-readable version is the Claude Doc "Agents v2: The Complete Plan".

| Stage | Version | Chunks, in order | Result | Target | Gate |
|---|---|---|---|---|---|
| 1 The POC | v2.0 | 20a-1 ✅ → 20d ✅ → 20a-2 ✅ (+ `archive/chunk-20a2-additions.md`) → Q2a ✅ → 13 ✅ → 11a ✅ → 20d-2 ✅ → CL1 ▶ | Website → tested, branded assistant → link for your organisation or invited people, a website bubble, live numbers and an inbox. Public links stay off | Late Nov 2026 | G1 |
| 2 Agent core | v2.1 | 3b → 4 → 7 → 8 → 16a → 8L | Workspace (filesystem agent), profiles, managed memory, history search, owner-approved learning | Late Dec 2026 | G2a (new) |
| 3 Quality | v2.2 | Q1 → Q2 | Checkups and the live scorecard | Mid Jan 2027 | — |
| 4 Building blocks | v2.3 | 5 → 6 → 6F → 9 | Owner's own lists and tools, light follow-ups, media and voice | Early Feb 2027 | G2 |
| 5 Templates | v2.4 | 18 → 19 → 20 | Save, share and install assistants (booking, reviews, leads…) | Late Feb 2027 | G5 |
| 6 Conversations, team and public links | v2.5 | 10 → 11 (11a's light inbox ships in Stage 1) → 15a → 20e | Buttons and media, the full team inbox, public links (crisis classifier v2, then the landing page) | Mid Mar 2027 | G3 + G1b |
| 7 Trust and the owner | v2.6 | 14 → 15 → 16b → 17 | Approvals, Never check, Why?, owner on WhatsApp | Late Mar 2027 | G4 |
| 8 Ready for customers | v2.7 | 21 | Privacy, CI evals, cost cap, rollout | Early Apr 2027 | G6 |

### Changes to chunks

- **4 Workspace (was "Pages and the context workspace")** moves to Stage 2, before memory. The tree gains `/skills/*`. Tools: `list`, `read`, `grep`, `search_knowledge`, and `write` only to `/contacts/<id>/USER.md`, the notebook and `/scratch`. Stage 1's learned facts and Owner notes migrate into `/knowledge` and `/org`.
- **8 Memory** adds managed memory: USER.md with fixed sections (preferences, context, open items, relations), each line sourced and dated; new facts update their line; a nightly tidy (merge duplicates, close finished items, expire short-lived ones, newest wins on conflict); a per-run budget (summary + relevant lines); health packs store only non-clinical details by default.
- **16 splits:** 16a History search and summaries (Stage 2); 16b "Why?" (Stage 7).
- **8L Learns from conversations (new, Stage 2):** proposes answers, corrections to `/knowledge` and `/org`, and skills in `/skills`; the owner approves each; approved items also become checkups. Fully automatic learning stays in v3.
- **6F Follow-ups, light (new, Stage 4, brought in from v3):** triggers on a list change or a time offset send an approved WhatsApp template, bot page message or email, with quiet hours, once per person and opt-out. Powers booking reminders and review collection. The visual flow builder stays in v3.
- **Gate G2a (new):** a pilot bot remembers a returning person across two channels; Forget works end to end; no clinical details in memory or logs; learning proposals approved or rejected by a real owner.
- **Gate G1** (ops: checkpoint DB, retention, reasoning effort, prompts published) now applies before Stage 1 goes live, not after 3b.

## Phase A — Engine

| # | Chunk | Repos | What you can test at the end |
|---|---|---|---|
| 1 | ✅ **LangGraph runtime with parity** | ally-ai | `/agent/run` answers like v1 |
| 2 | ✅ **Runtime switch** (v1, Shadow, v2), fallback, kill switch, run id on messages | ally-be, ally-web | Flip a bot to v2 and back |
| 3a | ✅ **Conversational agent:** the agent node, tool registry, `search_knowledge` as a tool, history, persona, grounding checks | all three | Natural small talk; cited answers; out-of-scope declines |
| 3r | ✅ **Review and refactor** of 1–3a | all three | Same behaviour, cleaner code |
| 3c | **Streaming and typing:** live status and steps, checked reply text revealed progressively, a hard run timeout, a WhatsApp typing indicator | all three | Preview shows the agent working; crisis text never streams |
| 3b | **Tool gateway:** internal routes with a per-run token, idempotency, `tool_runs`, a per-bot tool allow-list | ally-be, ally-ai | Every tool call is logged; a replay returns the stored result; a disallowed tool is refused |

## Quality — Checkups and the live scorecard (right after slice 1)

In the product these are called **Checkups** (the test questions a bot must pass) and the **Scorecard** (how it's doing with real people). Internally they reuse the eval machinery.

| # | Chunk | Repos | What you can test at the end |
|---|---|---|---|
| Q1 | **Checkups.** Test questions per bot, each with what a good answer must do: *answer and cite* (optionally which document, and key facts that must appear), *decline politely*, *ask a clarifying question*, *hand over*, *crisis reply only*, and *must not say* (phrases or claims). **Generated automatically:** from the bot's documents and pages (like 20a's readiness check), from its safety pack (crisis and medical probes), and from real conversations (a declined or thumbs-down question becomes a suggested checkup). Owners **add, edit, delete, pause and group** them, and can promote any real conversation turn to a checkup in one click. **Runs:** on demand, automatically after any change to the bot (persona, documents, pages, settings), and nightly. Results per checkup: pass or fail, the reply, its sources, why it failed (automatic checks first, then an AI grader for meaning). History per run, with "this got worse after Tuesday's change" flags and a link to the change. Cost cap per bot per day | all three | Open a bot → Checkups: about 20 generated; add one by hand; edit what a good answer must include; change the persona and see the checkups re-run and flag a regression; a declined real question appears as a suggested checkup |
| Q2 | **Live scorecard.** How the bot is doing with real people, updated as conversations happen (from the shared store, chunk 12): conversations and people today and this week; **answered with sources**, **declined** and **clarified** as shares; top unanswered topics; crisis replies; handovers (later); median response time; **thumbs up or down** on bot-page replies, with an optional comment; checkup pass rate over time; per channel (WhatsApp, bot page). Each number opens the conversations behind it. Alerts when the answered share or the checkup pass rate drops below a threshold the owner sets | all three | Chat on the bot page and watch today's numbers move within a minute; give a thumbs down and see it in the scorecard and as a suggested checkup; click "declined" and land on those conversations |

Templates (chunk 18) ship with their checkups, and the evals in CI (chunk 21) run every template's checkups.

## Phase B — Building blocks

| # | Chunk | Repos | What you can test at the end |
|---|---|---|---|
| 4 | **Pages and the context workspace.** Versioned Markdown pages in a virtual file tree: `/org` (with the explicit organisation name), `/agent`, `/roles/*` always loaded within a size budget; `/knowledge/*` and `/updates/*` (with expiry) read on demand. Tools: `list`, `read` (whole sections), `grep`; `search_knowledge` stays. Page editor with history and restore; an Updates screen. **Page visibility by role**, enforced in retrieval and `read` | all three | Edit AGENT.md and the next reply follows it; restore brings back the old version; an expired update is ignored; a managers-only page is never read for an employee |
| 5 | **Collections core.** User-defined collections: field types, constraints (`unique`, `capacity` with a waitlist, `limit_per_person`, status transitions), **recurrence** (every Tuesday until a date), views (table, board, calendar), CSV import and export, per-collection and per-field permissions including `never_store`, `masked` and retention. Rules tables | ally-be, ally-web | Build "Slots" and "Appointments" from scratch in the dashboard; a taken slot is refused; the 21st person in a class of 20 is waitlisted; a weekly booking creates one record per week |
| 6 | **Generated collection tools.** `find_*` (filters, ranges, sort, count and sum), `create_*`, `update_*` and `check_rules`, generated from each collection's schema and exposed through the gateway. Constraint errors come back as plain reasons; results are citable, so grounding covers them | ally-ai, ally-be | "2BHK in Baner under 85 lakh" filters listings; "book Thursday 11:15" creates a record; "slot taken" is explained with alternatives; eligibility comes from `check_rules` |
| 7 | **People and relations.** A channel-agnostic contact identity (WhatsApp now, web later); configurable profile fields; **relations** (parent ↔ students, employee ↔ manager, lead ↔ assigned agent, contact ↔ records); team members with roles; groups and segments; profile panel in Conversations | all three | A parent sees each child's records; a lead shows its assigned agent; profile fields are editable by staff |
| 8 | **Memory: profiles and the agent's notebook.** Hermes-style memory you can read. **USER.md per contact** (preferences, context, open items, each with a source and date), written by `remember`, read by `recall`; the **agent's notebook** for business-level notes (`note`); memory settings per bot (what to remember, never store, how long to keep); view, edit and **Forget** in the dashboard; memory loaded into every run within a budget; memory writes visible in the run's steps | all three | Tell the bot "I prefer evenings" and next week it offers evening slots; the profile shows that fact with its source; Forget removes it and the next run doesn't know it; a "never store" item is refused |
| 9 | **Media in and voice.** Files on a person or record; read photos and documents into fields (cards, invoices, IDs) with masking; **voice notes transcribed** with language detection before the agent runs; **optional voice replies** in the user's language; sensitive images dropped after extraction | all three | A business-card photo fills fields with sources; a Marathi voice note is answered (in voice too, if on); an Aadhaar photo keeps only the last 4 digits |

## Phase C — Conversations

| # | Chunk | Repos | What you can test at the end |
|---|---|---|---|
| 10 | **Messages out: documents, media and interactive.** Replies can carry reply buttons, list menus, images with captions, documents and location pins, falling back to text where a channel can't show them; send a document attached to a person or record, with delivery tracking; templates outside the 24-hour window | all three | "Morning or Evening batch" arrives as buttons; three listings arrive as photos; an invoice PDF is delivered and tracked |
| 11 | **Team inbox and handover.** Staff see live conversations, **take over, reply from the dashboard, and hand back** to the bot; assignment (round robin or rules); each agent sees their own; handover with a promised reply time and an alert when it's missed; a conversation summary for whoever takes over | all three | Hand over, reply from the dashboard, hand back, and the bot continues with context; a missed promise alerts |
| 12 | **Shared conversation store.** Channel-agnostic conversations and messages, WhatsApp data backfilled, writes going to both during the switch | ally-be | WhatsApp history unchanged; new messages land in the shared tables |
| 12b | **Bot page: a shareable chat link.** A hosted, full-page chat for the bot at its own link (for example `chat.<domain>/b/<slug>`; since SB1 the address is `/chat/<id>`, a non-guessable id, and `/b/<slug>` redirects), using the `web` connector with streaming. **Branding:** logo, colours, cover text, suggested questions, the disclaimer. **Access:** public, organisation only, or specific people (email or phone list, with a one-time code), reusing the bot's access list. **Pre-chat questions** (Typeform-like): up to about 8 fields (text, email, phone, choice, date, a consent checkbox) asked one at a time before the chat starts. Answers are saved on the conversation and mapped to profile fields once People lands (chunk 7). **Protection:** rate limits per visitor, a bot check on public links, and a per-bot daily cap. Analytics: visits, starts and completed intakes | all three | Share a public link and chat from a phone browser with no login; a private link asks for a code first; the pre-chat questions appear one by one, and their answers show on the conversation; changing the colours or the suggested questions shows on the next load |
| 13 | **Website chat widget.** A small embed script that opens the bot page (12b) as a bubble on any website, reusing its branding, access and pre-chat questions; plus page rules and branding, page rules, Continue on WhatsApp with **memory and history carried over** | all three | Chat on a test page, continue on WhatsApp, and the agent remembers the earlier chat |

## Phase D — Trust, history and the owner

| # | Chunk | Repos | What you can test at the end |
|---|---|---|---|
| 14 | **Abilities and approvals.** Every built-in and generated ability gets Do it / Ask me first / Never with an **approver** (owner, the assigned person, or a related person such as the manager); a LangGraph `interrupt` pauses the run; approvals inbox on the web and **approve/deny buttons on WhatsApp**; the run resumes in the same conversation | all three | "Cancel within 24 hours" pauses; the approver taps Approve on WhatsApp; the bot confirms to the patient |
| 15 | **Never check and learning mode.** Every reply is checked against the bot's Never list before sending; learning mode sends unsure replies to the owner as drafts first | ally-ai, ally-be | A reply breaking a Never rule is blocked and logged; in learning mode the owner approves drafts |
| 15a | **Crisis classifier v2** (slice 1). The crisis check gets the recent turns as context; its prompt gains benign look-alikes ("what if I miss a day", "I'm done for today", "dead tired"); a crisis eval set (about 30 real phrasings in English, Hindi and Hinglish, including indirect ones, plus about 30 look-alikes); ship only with **zero missed crises** and fewer false alarms; published as a new prompt version after review | ally-ai, ally-be | The crisis eval shows 0 misses and fewer false alarms than v1; "and what if I miss a day?" after a streaks question is no longer a crisis |
| 16 | **History: search, summaries, topics and "Why?".** Every conversation searchable, with a summary; the agent can `search_history` ("what did we discuss last month?"); unanswered and handed-over questions grouped into topics; a plain-language "Why?" card on every reply (pages, records, memory, rules and abilities used) | all three | Search "refund" across chats; the bot recalls an earlier conversation when asked; Why? matches the run |
| 17 | **Owner on WhatsApp (manager mode).** The owner's number is recognised: **teach** ("we're closed Monday" becomes a proposed Update or page edit to confirm), **ask** ("how many bookings today?", "what did people ask about this week?" from collections and history), **pause and resume** the bot, and approvals in the same chat | ally-be, ally-ai | Text "closed Monday", confirm, and customers are told; ask "bookings today?" and get the count; "pause" stops replies until "resume" |

## Phase E — Templates

| # | Chunk | Repos | What you can test at the end |
|---|---|---|---|
| 18 | **Template format, install and export.** `template.yaml` with pages, collection schemas and sample rows, people fields and relations, memory settings, ability settings, rules, setup questions and eval cases. Install into a bot; export any bot as a template (without records, people or memories); versioning; the safety layer can't be removed | all three | Export the clinic bot, install it as a new bot with a different name and hours, and its evals pass |
| 19 | **Template builder, sharing and the official set.** Build or edit a template in the dashboard or as files; share within the organisation or by private link; import. Ship ten official templates (mental health FAQ, clinic, travel, shop, SaaS support, coaching, real estate, gym, public-services helpdesk, HR), each with passing evals | all three | Someone outside the team imports a shared template link and has a working bot |
| 20 | **Onboarding: templates and sandbox** (extends 20a). Pick a template or "start blank"; paste a website or upload documents to draft pages and sample rows; answer the setup questions; try it on the sandbox number with a join code; connect WhatsApp, all in under 10 minutes | all three | A new user goes from nothing to a live test chat in under 10 minutes, timed |
| 20a | **Agent-first onboarding, quick-start** (slice 1; see `SLICE-1.md`). A builder agent (`/builder/step`, streaming) talks with the owner while a live canvas fills in; it reads the website visibly, shows what it learned with links to each page, detects the industry and applies a **safety pack**, asks only about gaps, proposes 2–3 designs ("coming soon" for booking and orders), builds the bot, runs a **readiness check** of 10–15 questions with sources, then publishes a **branded bot page link**, QR code and share text. Afterwards, "change it by chat" with before-and-after, Confirm and Undo. All changes are JSON patches to a `BotDraft`, validated and applied by ally-be through one `BotDraftService` that chunks 18–20 extend later | all three | For each fixture site (mental health, clinic, lab, pharmacy, wellness, D2C, coaching, real estate, SaaS, restaurant): website to shared link in under 5 minutes, a readiness check with 0 unsourced answers, the right safety pack, and the bot answers by link |

## Phase F — Ready for customers

| # | Chunk | Repos | What you can test at the end |
|---|---|---|---|
| 21 | **Privacy, quality and rollout.** Consent and opt-in records; data export and delete on request (India's DPDP Act), covering memory, history, records and files; retention jobs; per-template evals in CI; load test; per-bot cost cap; Home (needs-you list, weekly numbers, top topics); a migration tool to move v1 bots to v2 | all three | Export and delete a contact's data end to end; CI blocks a template whose evals fail; Home matches the data |

## Still in v3

Campaigns and routines (broadcasts, announcements, daily digest, campaign templates), the visual flow builder, fully automatic learning, connectors, MCP and any API as a tool, the public template gallery and skills store, forms and WhatsApp Flows, Slack and Teams, custom domains and multi-page sites.

Light follow-ups (6F) and owner-approved learning (8L) moved into v2; fully automatic learning and the visual flow builder stay in v3.

## Release gates

| Gate | After | What must be true |
|---|---|---|
| **G1: first real bot on v2** | before Stage 1 goes live (was after 3b) | Ops: checkpoint DB, retention, reasoning effort, agent prompt published. Ally FAQ in Shadow for a week (≥ 95% match on intent and decline, no crisis differences), then v2 with Agent mode |
| **G2a: the agent core** | 8L | A pilot bot remembers a returning person across two channels; Forget works end to end; no clinical details in memory or logs; learning proposals approved or rejected by a real owner |
| **G2: blocks and memory live** | 9 | A pilot clinic runs bookings on Collections (built from blocks, not code) and the bot remembers returning patients; Forget and masking work end to end; no PHI in logs |
| **G1b: public bot pages live** | Stage 6 (15a) | The crisis classifier reviewed end to end (deferred from 3c) before any **public** bot page goes live; rate limits and the daily cap on; one internal and one pilot bot shared by link |
| **G3: team-ready** | 11 | A pilot business with staff uses the team inbox and rich messages; the widget is on one website |
| **G4: trusted, visible, owner-run** | 17 | Approvals, the Never check, history and Why? in use; the owner runs the bot from WhatsApp; learning mode for each new bot's first week |
| **G5: anyone can build** | 20 | Ten official templates pass their evals; a non-Ally user builds and shares their own template; onboarding under 10 minutes |
| **G6: v2 complete** | 21 | Privacy controls, CI evals, cost cap, v1 bots migrated |

## Order and timing

The order is the Stages table above: Stage 1, the POC (20a-1 → 20d → 20a-2 → Q2a → 13 → 11a → 20d-2 → CL1), to v2.0 in late November 2026, then Stages 2–8 to v2.7 in early April 2027. 15a and 20e moved to Stage 6 with public links (9 Nov 2026); public links stay off until then.
