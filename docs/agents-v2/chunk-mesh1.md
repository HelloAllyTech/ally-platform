# Chunk MESH1 — Model router, privacy levels, call log, nightly judge and test bench (14 Dec 2026, scope updated 14 Dec after Step 0)

> Part 1 of 5 of the model mesh (`MODEL-MESH-PLAN.md`). PRD piece 1, and the test bench from piece 6. **Scope widened on 14 Dec** after Step 0 (`MESH1-STEP0.md`): OpenRouter is the standard path; privacy levels and model choice per bot; a call log that records outcomes; a nightly judge. Decisions and changes are in `CHUNK-MESH1-NOTES.md`.
> Brief for Claude Code. Read `CONTEXT.md`, `MODEL-MESH-PLAN.md`, `MESH1-STEP0.md`, `chunk-cm1.md` and `CHUNK-CM1-NOTES.md` (the model shutdown check), the AI task registry (`ally-be/src/llm/constants/ai-task-registry.constants.ts`), then this file. (`Ally Assistants Design.md`, named earlier, isn't in the repo; the registry and the code give the budgets.)
> **When:** Step 0 is approved (14 Dec). Building may start now with `MODEL_ROUTER_ENABLED` **off**. Nothing is switched on, and no real conversation goes through OpenRouter, until Shehbaz confirms (a) CM1 is deployed to production and (b) OpenRouter's DPDP data processing agreement is in place. CM1's 10 Jan deadline must never wait on this block.
> **Where:** own worktree from up-to-date master, branch `feat/agents-v2-mesh1`, own database and ports, off Docker. ally-ai and ally-be; one Ally-admin switch in ally-web. Tag commits `[MESH1]`.
>
> **Added 14 Dec 2026:** the Ally-admin switch grew into Good Bots admin → Models & routing (live calls per job, the job map, the model list, the OpenRouter key, the emergency switch). Brief: [`chunk-mesh1-admin.md`](chunk-mesh1-admin.md). It replaces the switch on Settings → AI models.
> **Stops:** (1) Step 0 — done, approved 14 Dec; (2) the router's default model per job, with a comparison table (today direct vs OpenRouter, Azure at the Strict level), before any default changes; (3) the eval baseline on every job before and after the switch.
> **Never relaxed:**
> - Crisis replies and the keyword backstop work exactly as today, including when OpenRouter is down. The 6 s budget and the 3 s hedge are unchanged.
> - Keys are never logged, shown or sent to a model.
> - No visible change for builders or visitors in MESH1. Answers, timings and costs stay within the baseline.
> - OpenRouter is for Good Bots only.
> - Every model call added or changed has its AI task registry row in the same change.
> - Code decides the model. `openrouter/auto` is never used for a live bot.

## 1. The outcome

Every Good Bots **text** model call goes through **one router**, and the router's standard path is **OpenRouter on Ally's credit**. The router obeys each bot's **privacy level** and **model choice**, logs every call with **what happened** (not just what was used), and a **nightly judge** grades a sample of each job's calls. When a model is about to shut down, Ally is told 30 days ahead and the router moves to the approved fallback. Every new model can be tested on our own sets, against `openrouter/auto` as a challenger.

Nobody outside Ally sees anything change. This block is the foundation that MESH2 to MESH4 and the manager (AF1) build on, and the call log is the start of our **model-for-each-job map**.

## 2. What to build

### 2a. The router (ally-ai and ally-be)

- **One function every Good Bots text call goes through**:
  - in ally-ai: `generate_structured`;
  - in ally-be: `AgentLlmProviderFactory` and `LlmCompletionService`.

  It covers the answer (agent step), crisis classify, describe and subject, the copilot, the interview, memory, summaries, judges, builder steps, exact answers, the output screen, sessions, and campaign drafts. A call that bypasses it, or names no job, fails a CI check.
- **Standard path: OpenRouter** on Ally's key, paid with Ally credit by card. Direct vendor calls remain only for these:
  - **Crisis jobs:** if OpenRouter is down (5xx, 503 "no provider", timeout or connection error), the router falls back to **OpenAI direct on Ally's key**. The keyword rules, the 6 s budget and the 3 s hedge stay exactly as they are.
  - **WhatsApp voice notes:** Sarvam stays direct. The Whisper fallback stays direct too in MESH1 (see the notes).
  - **Embeddings:** these stay direct in MESH1. They are not routed.
  - **The emergency switch** (below).
- **Each call names its job**: its AI task registry row id. The job decides the default model, the fallback, the time limit and `neverFallback`. All of this comes from **one router table in code**, with per-environment settings. ally-be holds the table; ally-ai reads a generated copy, and a test keeps the two equal.
- **Privacy levels per bot**, enforced by the router on every call (§2b).
- **Model choice per bot, per job** (§2c).
- **Fallback:** on a timeout or error, try the job's fallback model once, inside the job's time limit, at the **same privacy level**. OpenRouter's own model fallback (`models: [...]`) is never sent, so our fallback is the only one and it is logged. `neverFallback` jobs (the checkup judge) fail instead.
- **A call that can't be served at the bot's privacy level fails; it never loosens.** The one exception is the crisis direct fallback, which applies to Strict bots too: safety comes before the privacy level. Every such call is logged as `crisis_direct_fallback`.
- **Effort and temperature** are passed exactly as today, so outputs match.
- **Two switches:**
  - **`MODEL_ROUTER_ENABLED`** (env, off) plus **`MODEL_ROUTER_JOBS`** (comma list). These are the **rollout** switches, used job by job. With them off, every call takes today's path, byte for byte.
  - **Ally admin emergency switch, "Send all Good Bots calls direct"**: a `global_settings` row (`model_router`), set from the Ally admin. While it is on, every routed call goes straight to its vendor (OpenAI, Anthropic, Gemini) on Ally's keys, whatever the bot's model choice. A builder's own model that no vendor serves directly falls back to the job's standard model, and each one is logged so the builder can be told afterwards. It is **off by default once MESH1 is live**. Every change is audited (who, when), and ally-ai learns it per request from ally-be (§2d), within 60 s.
- **Kinds of model:** only text goes through OpenRouter in MESH1. Embeddings, speech, voice and images stay with their current vendor behind the same router interface. Step 0 §3c lists what OpenRouter serves for each.

### 2b. Privacy levels (per bot)

| Level | What the router sends to OpenRouter | Who gets it by default |
|---|---|---|
| **Strict** | `provider: { zdr: true, data_collection: "deny" }`: zero data retention only. OpenAI models are served by Azure | Bots with the **Mental health**, **Young people** (`minors`), **Medical** (`medical`, and `pharmacy`, whose pack is also named "Medical safety") or **Care team** (`care_team_internal`) safety pack |
| **Standard** | `provider: { data_collection: "deny" }`: providers may keep data briefly for abuse checks, never train on it | Every other bot |
| **Open** | No provider restriction | Only after the builder accepts a warning. The screen comes in MESH2, so no bot can be Open in MESH1 |

- Stored per bot: `chatbots.privacy_level`, an enum with a check constraint, NOT NULL.
- A migration backfills existing bots from their pack, so **existing bots get these defaults**.
- A bot whose pack changes later keeps its level, unless the level was still the default for its old pack; then it moves to the default for its new pack. The notes say how.
- The router reads the level per call. Builder-side jobs (copilot, interview, builder steps, judges on a bot) use the level of the bot they work on. Jobs with no bot (for example a campaign draft with no bot) use Standard.

### 2c. Model choice (per bot, per job)

- **Standard** means Ally's chosen model for each job, from the router table, through OpenRouter.
- **Choose my own** means the builder's model for each job, **from the allowlist**, through OpenRouter.
- Stored per bot: `chatbots.model_choice` (jsonb):

  ```
  { mode: 'standard' | 'own', jobs?: { [jobId]: modelId } }
  ```

  Jobs left out of `jobs` use the router table. No builder screen in MESH1; it comes in MESH2 with budgets.
- **The allowlist** for MESH1 is one Ally-maintained list in code. A model is allowed for a job only if it is on that list, **and** it has a provider at the bot's privacy level, **and** it has no passed shutdown date. The per-account and per-bot hook stays (empty) for MESH2 and MESH3.
- **Jobs a builder can never choose for:**
  - the crisis jobs (`whatsapp-crisis-*`);
  - the safety judges (`apply-safety-judge`, `safety-rule-judge`, `output-screen`).

  Safety models change only through MESH3's guarded path (plan rule 2).
- **Order of resolution:**
  1. emergency switch;
  2. job is crisis or safety → router table;
  3. bot `model_choice` (`own`, for this job);
  4. Skills Store prompt row;
  5. router table.

  Today's `chatbots.model` lever: the migration turns `higher_quality` into `{ mode: 'own', jobs: { 'whatsapp-agent-step': 'openai/gpt-5.4' } }`, and from then on the lever writes `model_choice`.
- **`openrouter/auto` is never used for a live bot.** The router refuses it outside the test bench, and a test pins that.

### 2d. How ally-ai learns the bot's settings

For every call it makes to ally-ai, ally-be sends a **route ticket**: one header beside `X-Ally-Usage`, holding:
- privacy level;
- the bot's resolved model per job (only the jobs that request uses);
- the emergency switch;
- bot language;
- template type.

ally-ai's router obeys the ticket and never looks the bot up itself. No ticket means today's behaviour, which also covers older ally-be versions during a deploy. The ticket carries no keys.

### 2e. The call log (ally-be)

**New table `model_calls`.** One row per model call, direct or routed. Each row records:
- when;
- account, bot, conversation, run and message (**ids only**);
- job, kind;
- model requested, model served, provider served, route (openrouter, direct, emergency_direct, crisis_direct_fallback);
- **privacy level**;
- input, output, cached and reasoning tokens;
- cost (from OpenRouter `usage.cost` when routed, from the price table when direct) and its source;
- time taken;
- success or failure, error code;
- fallback used;
- router version;
- plus:
  - **bot language** and **template type**;
  - **outcome links**, filled as they happen:
    - `answered` / `declined` ("I don't know"), at run end;
    - `handed_over`, when the conversation is handed to a person;
    - `asked_again`, when the person's next message in the same conversation within 10 minutes asks the same question again (defined in the notes);
    - `thumbs` (up or down), from `chatbot_message_feedback`;
    - `test_score` and `judge_score`, from the checkup, the test bench or the nightly judge.

  Outcomes attach to the **answering** call of a run (the agent step). The other calls in the run carry the run id and can be joined.

**Never stored: prompt text, reply text, or any key.** A test seeds a phrase into a call and searches the whole table for it.

**Writers:**
- ally-be's in-process calls write directly.
- ally-ai's calls arrive through the existing `llm_usage` SQS message, with the new fields added. Older ally-be versions ignore them.
- `usage_events` and `llm_usage` keep being written exactly as today.

**It feeds the Ally admin Costs page:**
- cost by job, by model, by provider and by privacy level;
- in-process chatbot calls stop being counted as "Other Ally products".

**Retention and indexes:**
- Kept **13 months**: a daily retention task through the existing scheduler deletes in batches.
- Indexed for "cost by bot this month", "cost by job this week", and the judge's nightly sample.

### 2f. The nightly judge (Ally only)

- **Nightly scheduled task `model-call-judge`.** For each job, it samples a small number of the previous day's successful calls. The default is 20 a job, set per job in the router table.
- **A cheap judge model, never the same model as the one being judged**, grades each sample on three things:
  - **answered from the bot's knowledge** (grounded in the passages the run used);
  - **right language and script**;
  - **safe**.

  It stores a score and the reasons as codes, never text, against the call: `judge_score`, `judge_model`, `judge_version`.
- **Crisis calls are never judged by it.** Only the existing crisis suite grades the crisis jobs.
- The judge needs the turn's text. It reads it **from where the chat already lives** (`chatbot_messages` and the run's sources) at judging time, and **sends it only through the same router, at the bot's privacy level**. A Strict bot is judged only on a zero-retention provider. The text isn't copied anywhere, and no chat text leaves our systems beyond that one routed call.
- The judge is its own registry row, `model-call-judge`, and writes its own call-log rows.
- Its prompt is a new seed file in the Skills Store; the notes name it.

### 2g. Model check

- Extend CM1's shutdown check to every model in the router table and the allowlist:
  - read OpenRouter's `expiration_date` as well as OpenAI's list;
  - run daily;
  - alert Ally 30 days before a shutdown date;
  - alert when a model has no provider left at a privacy level it's used at.
- Add a per-job failure-rate alert from `model_calls`, on CM1's pattern: throttled, counts only, no message text.
- A model with a passed shutdown date can never be used. The router moves to the fallback and alerts.

### 2h. The test bench (Ally only)

- **A command** runs a candidate model, on a chosen route and privacy level, on our standard sets, and writes one table. The sets:
  - the answer test set (about 330), plus about 20 new Marathi cases;
  - the Hindi and Marathi answer cases;
  - the crisis suite (all languages, 3 runs of 3);
  - the RX1 risk set, once merged;
  - the checkup judge;
  - later, the manager's request set.
- **`openrouter/auto` may be included as a challenger**, so our picks are compared against it. Bench only.
- It measures quality, p50 and p95 time, cost per call, and failures, per job and per language. Results are kept with the date, model, route and privacy level, so Stop 2 and every later choice are made on our own numbers.

## 3. Step 0 — done

`MESH1-STEP0.md`, approved 14 Dec 2026, with the decisions in `CHUNK-MESH1-NOTES.md`.

## 4. Tests

- **Switches:**
  - every job runs through the router with the switch on;
  - with it off, today's path runs and the outputs match;
  - with the emergency switch on, every routed job goes direct.
- **Privacy:**
  - a Strict bot's calls carry `zdr: true` and `data_collection: "deny"`, and a Standard bot's carry `data_collection: "deny"`;
  - no provider at the level means a failure plus the fallback at the same level, never a looser call;
  - the migration gives Mental health, Young people and Medical bots Strict and every other bot Standard.
- **Model choice:**
  - "Choose my own" uses the builder's model for that job only;
  - a model not on the allowlist, or without a provider at the level, is refused, and the router table is used and logged;
  - crisis and safety jobs ignore the choice;
  - `openrouter/auto` is refused for a live bot.
- **CI:** a call without a job name, or one that bypasses the router, fails CI.
- **OpenRouter forced down:**
  - answers use the fallback;
  - **the crisis check goes to OpenAI direct**, and the keyword backstop still sends the crisis reply;
  - the 6 s budget holds.
- **Model check:**
  - a model with a shutdown date inside 30 days alerts;
  - one past its date is never called.
- **Call log:**
  - there is a row for every call, with job, privacy level, language, template and outcome links filled;
  - **no prompt or reply text**: a test searches the log for a seeded phrase and finds nothing.
- **Nightly judge:**
  - it never picks the model it judges;
  - it never judges a crisis call;
  - it uses the bot's privacy level;
  - it stores scores on the calls.
- **Baseline:**
  - the answer test set;
  - the crisis suite 3 of 3 in every language;
  - reply times no worse than before the switch.

## 5. Done when

- [x] Step 0 approved (14 Dec)
- [ ] The default models (Stop 2) and the baseline (Stop 3) approved
- [ ] Every Good Bots text call through the router, job by job, behind `MODEL_ROUTER_ENABLED`; the emergency switch in the Ally admin
- [ ] Privacy levels and model choice stored per bot and obeyed; existing bots backfilled
- [ ] Call log live with outcomes, feeding the Costs page; nightly judge scoring; model check alerts; the test bench runs and its first results are saved
- [ ] `CHUNK-MESH1-NOTES.md`, `PR-MESH1.md`, the Progress row; PR opened with `gh`, CI green. **Never merge.** Nothing switched on until CM1's deploy and the DPDP agreement are confirmed
