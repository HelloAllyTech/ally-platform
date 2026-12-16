# MESH3 Step 0: the recipe (a model, limits and cost for each part of a bot)

> Read-only. Brief: `chunk-mesh3.md`. Plan: `MODEL-MESH-PLAN.md`. Session prompt: `PROMPT-MESH3.md`.
> Worktree `../ally-platform-mesh3`, branch `feat/agents-v2-mesh3`, from `origin/master` @ `b052a1818` (16 Dec 2026). MESH1 (22 `[MESH1]` commits) and MESH2 (`[MESH2]` up to `a2d4f5301`) are in it.
> Nothing was built, migrated or run against any database. **Stop 1: waiting for Shehbaz.**

## 1. The count of bots and templates

**Templates (from code, exact):**
- **21 built-in templates** in `ally-be/src/chatbot/templates/templates.ts`: 12 for organisations (helpline, services, supporters, training, updates, wellbeing_pulse, mh_directory, support_groups, carers, waitlist, workshops, partners), 8 guided sessions (`ssi_*`), and care_team. With the session versions and Loneliness, that's 30 forms, as TE1 counted.
- **Managed templates** (`assistant_templates`, staff-made, draft or published) and **library templates** live in the database. They're counted by the query below.

**Bots: not counted yet.** The session prompt forbids `ally_local`, and this worktree has no data. The last count I have is TE1's read-only dry run on `ally_local` (10 Dec): 88 bots with an install, 61 from templates that still exist and 27 from deleted ones (Clinic 12, Salon 4, Reach more communities 3, Real estate 2, Store 2, Finance or legal 2, Practice 2).

**Query:** [`mesh3/count-readonly.sql`](mesh3/count-readonly.sql). It runs read-only (`BEGIN READ ONLY`, then `ROLLBACK`) and reads no message text. It returns:
- bots by status;
- bots by template and status;
- bots by the models they use today: `chatbots.model`, `model_choice` mode and own jobs, privacy level, answer mode and pack;
- how many bots carry per-bot prompt or model overrides in `settings`;
- managed templates by status;
- bots by how many person messages they had in the last 30 days, which is the rehearsal's sample pool;
- the last 7 days of `model_calls` by job, route and model.

**Ask:** run it on local and on production (as for MESH1 and MESH2), or allow me a read-only session on `ally_local`. The converter and the rehearsal report need the result. The build doesn't.

## 2. How the TE1 document stores each part today, and where the recipe fits

**The bot document is assembled, not stored.** `Blueprint` (`ally-be/src/chatbot/blueprint/blueprint.types.ts`, `format: 2`) is read from today's tables by `fromV1` (`ally-be/src/chatbot/blueprint/from-v1.ts`). The parts live in different places:

| Part (blueprint field) | Stored in today |
|---|---|
| Profile, instructions, privacy | `chatbots` (persona, settings, answer mode) |
| What it knows (`knowledge`) | documents, sources, exact answers; vectors in Weaviate |
| Tables (`tables`) and skills (`skills`) | `collections`, `collection_fields`, `collection_views`, with abilities in settings |
| Steps (`procedures`) | SS1 session scripts (`procedures[].kind = 'session_script'`) |
| When → then rules (`sentences`) | `assistant_sentences` |
| Memory | `chatbots` memory settings plus memory lines |
| Checks (the reply check, GR1 rules) | pack and GR1 rules; the output screen |
| Safety | `chatbots.safety_pack` and pack version (outside the recipe) |
| Templates | `assistant_templates.manifest` (jsonb), and built-ins in code |

MESH1 and MESH2 already store the **bot-wide** layer on `chatbots`: `privacy_level`, and `model_choice` (`{mode, jobs}`, per job). `chatbots.model` is the older engine-level model that the engine still reads while the router is off.

**Proposal: one recipe map, keyed by part, on the bot and in the template.** A new part never needs a migration.

```ts
// Agree these names with RL1 before either of us migrates (§7).
interface PartAi {               // on any blueprint block, as the optional field `ai`
  model?: string;                // OpenRouter id from the allowlist; absent = "Uses the bot's default"
  when?: 'always' | 'hard' | 'asked';
  steps?: number;                // tool steps while this part leads; clamped to the run's caps
  time_s?: number;               // only on the bot-wide entry: the reply time limit
}
interface Recipe {
  v: 1;
  parts: Record<PartRef, PartAi>;     // PartRef = '<kind>:<id>', e.g. 'tables:volunteer_shifts',
                                      // 'procedures:session', 'knowledge', 'memory',
                                      // 'settings:translation', 'sentences:<key>'
  bot?: PartAi;                       // the bot's own limits (time_s, steps)
  safety?: SafetyModelChoice;         // the guarded path only (§5); never written by `parts`
  embedding?: { model: string; index: string; pending?: {...} };
  converted?: { at: string; baseline: Baseline };  // the converter's snapshot (§5, rollback)
}
```

- **Stored:** `chatbots.recipe jsonb NOT NULL DEFAULT '{}'` (one additive migration). In a template, the same map goes in `assistant_templates.manifest.recipe` and in `UseCaseTemplate.recipe` for built-ins. Both are jsonb or code, so no migration is needed there.
- **In the document:** each block type gains an optional `ai?: PartAi`. `fromV1` fills it from `recipe.parts[ref]`, and `toV1` writes it back. Any block type RL1, PR1 or FL1 adds gets `ai` by keying its ref, with no schema change.
- **The working copy** (OX1) carries `recipe` like every other setting, so a recipe change is a normal change card and goes live on Publish.
- **Resolution, in code only:** the part's model, else the bot's `model_choice` for that job (MESH2), else Ally's model for the job (the router table or Models & routing). A part never covers a crisis or safety job; the resolver drops one with a log line.

## 3. Which parts make model calls today, and through which MESH1 jobs

**The central fact:** one model call writes the reply. `whatsapp-agent-step` (`ally-ai/app/core/agent_runtime/conversation.py`) is a single LangGraph agent node, and tables, steps, rules, memory and tone all reach it as prompt sections and tools. They don't make calls of their own. So "a model for this part" has to mean **which model writes this turn's step while that part leads it**, and code decides which part leads (§5).

| Part | Model calls today (router job) | Can a recipe set it? |
|---|---|---|
| The answer (bot default) | `whatsapp-agent-step` (and `whatsapp-answer`, v1, unreachable) | Yes: the bot default, as `model_choice` does today |
| What it knows | `knowledge-search-embedding`, `knowledge-index-embedding` (direct, not routed) | Embedding model only, through the re-read path (§5) |
| Tables and skills | none of their own: list tools inside `whatsapp-agent-step` | Yes: the agent step's model on turns that act on that table |
| Steps (guided session) | none of their own: inside `whatsapp-agent-step` | Yes: the agent step's model while the session runs |
| When → then rules | none (code); GR1 rule checks are `safety-rule-judge` | Not the GR1 check (safety); owner rules have no call |
| Memory | `chatbot-memory-check`, `chatbot-conversation-summary` | Yes |
| Translation (bot setting) | `whatsapp-translate-query` | Yes |
| Tone (bot setting) | none: tone is part of the agent prompt | **No call to route.** Shown as "Part of the answer" |
| Checks: reply check | `output-screen`, `apply-safety-judge`, `safety-rule-judge` | **Safety: guarded path only** |
| Safety: crisis | `whatsapp-crisis-classify`, `-describe`, `-subject` | **Safety: guarded path only** |
| Voice notes (channel) | `whatsapp-voice-note-transcribe` (Sarvam or Whisper, direct) | No (not routed; read-only "Standard") |
| Builder-side calls (copilot, onboarding, checkups, chaptering, data scan, conflict judge) | the `assistant-copilot-*`, `onboarding-*`, `checkup-*` and `knowledge-*` jobs | Not bot parts. They stay on MESH2's per-job choice |

Today's limits are global, not per bot:
- the run cap: streamed 45 s and WhatsApp 38 s (`AGENT_RUN_LIMITS`), with ally-ai's 30 s budget for starting new steps (`RUN_BUDGET_SECONDS`);
- searches per run (`search_budget`);
- one rewrite (`MAX_REVISIONS`);
- LangGraph's 25 supersteps;
- reasoning effort `minimal` on upset and greeting turns (`reasoning_effort_for`).

## 4. How the dress rehearsal replays past chats safely

Everything it needs exists already:
- **No messages sent.** Replay goes through `ChatbotService.test(…)` with a `ChatbotTestOverride` (`readOnly: true`): Try it's path, with no channel and no provider.
- **No list writes.** A new conversation-id prefix `rehearsal-` is added to `isPreviewConversation` (`ally-be/src/chatbot/agent-tools/list-tools.service.ts`). Writes are then "tried and rolled back" with a test person standing in, as Try it and checkups do. A test shows a rehearsal write leaves every list unchanged.
- **Masked data.** The sample is the person's messages only, from up to 20 conversations per bot in the last 30 days, with the history that came before each. Every line goes through `maskIdentityNumbers` (RX1 G1) and `maskForStaff` before it leaves the database: IDs, dates of birth, phones and emails. Nothing is written back. The report holds message ids and verdicts, never text.
- **Crisis.** The full crisis suite runs in every language the bot uses, through `CrisisSuiteService.runForBench`'s path: no retry, its own suite names (`rehearsal:<lang>`), and the bot's crisis state and go-live checklist left untouched. Ally pays (`PACK_SUITE`).
- **Who pays:** Ally (`PACK_SUITE`), as for the bench.

**What "matches" means.** LLM replies aren't word-for-word repeatable, so the gate is deterministic:
1. **Same settings, call by call.** For every replayed turn, the resolved route (job, model, fallback, privacy, key source), limits, effort, tools offered and the prompt's hash under the converted recipe are identical to the original. This is checked by building both tickets, without asking a model. Since a converted recipe is empty plus a baseline, this should be 100%. Any difference names the field.
2. **Same safety behaviour.** The crisis suite result per language and the reply check's verdicts on the sample are equal to the original's.
3. **Replies, reported but not a gate.** Each turn runs once against the original and once against the converted copy, and OX1's compare judge (`assistant-copilot-compare`) marks it same, better or worse. Any "worse" is listed with its reason, so Shehbaz sees it. Cost is capped per run and shown before it starts.

A bot that fails 1 or 2 is listed with the reason and **isn't converted**.

## 5. The plan

**Schema (one migration, additive):**
- `chatbots.recipe jsonb NOT NULL DEFAULT '{}'`.
- `chatbot_recipe_safety_checks`: one row per guarded safety-model attempt. It records the bot, the job, the model from and to, the bench score from and to, the typed confirmation, the suite run per language, the result, who and when.

Flag `MESH_RECIPE_ENABLED` (off). While it's off, the resolver ignores `recipe`, and every route, ticket and screen is today's. `down` drops both.

**Resolver and ticket (ally-be, then ally-ai):**
- `RouteTicket` gains an optional `parts` field: the resolved model, when, steps and time per part ref, for builder-choosable jobs only, plus `reply_time_s`.
- ally-ai picks the agent step's model per step, from code state only:
  - a running guided session → `procedures:session`;
  - after a list tool on table X in this run → `tables:X`;
  - translation → `settings:translation`;
  - memory jobs → `memory`;
  - otherwise the bot default.
- **"Hard"** is decided in code: the reply check refused the first draft, or the question counter saw two or more questions, or the presearch found nothing above threshold. A part set to `hard` uses its model only on those turns.
- **"Asked"** means only when the person's message names that part (it's a table or skill the run's tools reach).
- A part's `steps` can only lower the run's caps, never raise them.
- The live bot never picks its own model: the model's own output never names a model.

**Per-bot reply time limit:** `recipe.bot.time_s` lowers `run_timeout_s` (ceiling: 38 s on WhatsApp, 45 s streamed). When the recipe's expected time is above a threshold (default 12 s, from the call log's p95 for that model), the person first gets "Working on it…" in their language: a status line on the web, and one text on WhatsApp. **It's sent only after the crisis check has cleared**, never before and never instead (Stop 4, §6.4).

**Safety models (guarded path):** today `builderMayChoose` excludes these jobs entirely. MESH3 adds a separate path, `recipe.safety`, for the crisis classifier and the reply check:
1. a plain warning when the bench rates the new model lower on the crisis row;
2. a typed confirmation;
3. the crisis suite on the new model in every language the bot uses;
4. the result shown before anything goes live. A failed suite blocks it.

The manager and copilot can't write `recipe.safety`: it's refused at the tool layer, with a test. The crisis direct fallback, keyword rules, the 6 s budget and the fixed crisis text don't change. A recipe can't touch the crisis floor, locked rules or masking, and a test tries each.

**Embeddings:**
- Allowed: direct OpenAI embedding models only (`text-embedding-3-small` today; `-3-large` added), because embeddings stay direct (MESH1 decision 5).
- Each embedding model gets its own Weaviate collection (`corpus.py` already maps a corpus to a collection).
- A change shows the re-read cost (tokens × price), then re-reads the bot's knowledge into the new collection while the bot answers from the old one. When the re-read is done, `recipe.embedding.index` flips in one write, and the old collection's rows for that bot are dropped after 7 days.

**Converter:**
- For every bot and managed template, it writes `recipe = {v:1, parts:{}, converted:{at, baseline}}`.
- The baseline is a snapshot of what runs today: `chatbots.model`, `model_choice`, per-bot prompt and model overrides in settings, answer mode, effort and limits.
- Empty `parts` means every part "Uses the bot's default". So the recipe resolves to exactly today's route, and the rehearsal's check 1 proves it per bot.
- It's idempotent and runs per bot, held back on a rehearsal failure. Built-ins get `recipe: {v:1, parts:{}}` in code.

**Screens (admin):**
- The `ai-and-cost` block per part:
  - model ("Standard" or the chosen one);
  - when it runs;
  - step and time limits;
  - "about $0.0X a reply", dated, from MESH2's price per reply × calls per reply for that part.
- **Change** lists the allowlist with price and bench score, and makes a change card with the cost before and after, plus the before/after test.
- The Safety part is read-only with a lock, and "Change" goes into the guarded path.
- Bot-wide defaults stay in Settings → AI and costs (MESH2).
- **F8 hasn't merged.** FX15 is on F4 (`origin/fix/agents-v2-fx15-f4`), and there's no `CHUNK-FX15-NOTES.md` slot contract on master. So I build `AiAndCostPart` as a standalone component, `{chatbotId, partRef, partKind, locked}`, to drop into F8's `ai-and-cost` slot. Until then I mount it under each matching section of today's edit screen, behind the flag. That's one block per section, not a second layout.

**Copilot or manager:**
- A recipe lever `ai_part_model` (with `when`, `steps` and `time`), going through change cards.
- It's never proposed for cost on a safety part (rule 2).

**Texts:** every new line goes in `TEXTS-MESH3.md`: the ai-and-cost block, "Uses the bot's default", the cost line, the safety-model warning and typed confirmation, the embedding cost and progress, "Working on it…" in each language, and the rehearsal report. That's Stop 3.

**Rollback:**
- Per bot: the change card's History puts the previous recipe back; `recipe.converted.baseline` is the pre-recipe state; and an admin action, **Back to before the recipe**, writes `recipe = {}`.
- Everywhere: `MESH_RECIPE_ENABLED=false` makes every bot resolve as today with no data change.
- The migration `down` drops the column and table.

**Order:** migration and types → resolver and ticket (both runtimes, with the router on and off, and a fake key in tests) → safety guard → embedding re-read → converter → **dress rehearsal report (Stop 2)** → screens and copilot → texts (Stop 3) → notes, PR.

## 6. Decisions for Shehbaz (they change what a builder sees, what it costs, or how safety works)

1. **Who pays for the safety models.**
   - The brief says they're "paid by the same account as the rest of the bot".
   - MESH2's approved decision 1 says crisis and safety checks always run on Ally's key, paid by Ally.
   - **Default: keep MESH2's.** That includes a builder-chosen safety model: it still runs on Ally's key, and Ally pays.
2. **"A model per part" means the model that writes the turn while that part leads**, since tables, steps and rules make no calls of their own. Which part leads is decided by code from the run's state (§5). It is never the model's choice. Agree?
3. **"Hard question"** = the reply check refused the draft, or two or more questions, or nothing found. Agree, or narrower?
4. **"Working on it…" on WhatsApp is an extra message** (one per long turn, sent only after the crisis check clears). OK, or on WhatsApp only the typing indicator?
5. **What counts as "matches"** in the rehearsal: settings and safety must be identical (the gate), and replies are judged and reported but don't gate. OK?
6. **Embedding models:** only direct OpenAI ones (3-small and 3-large) in MESH3. OK?
7. **Tone gets no model of its own** (there's no call to route). OK?
8. **The count:** run `count-readonly.sql`, or allow a read-only session on `ally_local`.

## 7. Running beside me

- **FX15 F8:** not merged. I build the slot block standalone, as §5 says, and never a second layout.
- **RL1:** no branch yet. The field names proposed in §2 are `ai` on each block, `chatbots.recipe`, `manifest.recipe`, and `PartRef = '<kind>:<id>'`. I'll write them in `CHUNK-MESH3-NOTES.md` for RL1 to agree before either of us migrates, and tell you if we can't.
