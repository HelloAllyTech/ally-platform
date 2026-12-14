# Chunk MESH1 — Model router, call log and test bench (14 Dec 2026)

> Part 1 of 5 of the model mesh (`MODEL-MESH-PLAN.md`). PRD piece 1, and the test bench from piece 6.
> Brief for Claude Code. Read `CONTEXT.md`, `MODEL-MESH-PLAN.md`, `chunk-cm1.md` and `CHUNK-CM1-NOTES.md` (the model shutdown check), the AI task registry, `Ally Assistants Design.md` ("ally-ai agent graph" budgets table), then this file.
> **When:** Step 0 is read-only and may start now. Building starts only after **CM1 is merged and deployed**. CM1's 10 Jan deadline must never wait on this block.
> **Where:** own worktree from up-to-date master, branch `feat/agents-v2-mesh1`, own database and ports, off Docker. Mostly ally-ai, with the call log in ally-be. Tag commits `[MESH1]`.
> **Stops:** (1) Step 0's findings and the plan; (2) the router's default model per job, with a comparison table, before any default changes; (3) the eval baseline on every job before and after the switch.
> **Never relaxed:**
> - Crisis replies and the keyword backstop work exactly as today, including when OpenRouter is down.
> - No-retention, no-training providers only, unless a later block lets a builder loosen it.
> - Keys are never logged, shown or sent to a model.
> - No visible change for builders or visitors. Answers, timings and costs stay within the baseline.
> - OpenRouter is for Good Bots only.

## 1. The outcome

Every Good Bots model call goes through **one router**. The router sends it to OpenRouter on Ally's key, logs it, and can switch a job's model by changing one setting. When a model is about to shut down, Ally is told 30 days ahead and the router moves to the approved fallback. Every new model can be tested on our own sets before anyone uses it.

Nobody outside Ally sees anything change. This block is the foundation that MESH2 to MESH4 and the manager (AF1) build on.

## 2. What to build

**The router (ally-ai)**
- One function every Good Bots model call goes through: answer, crisis classifier, reply check, copilot, interview, summaries, embeddings. Calls that bypass it fail a CI check.
- Each call names its **job** (the AI task registry row: `answer`, `crisis-classify`, `copilot-plan`, `embed-knowledge`…). The job decides the model, the fallback, the time limit and the provider rules, from one table in code with per-environment settings.
- Provider rules: OpenRouter's zero-data-retention routing on every call; no provider that trains on data. A call that can't be served under those rules fails, it doesn't loosen.
- **Fallback:** on a timeout or error, try the job's fallback model once, inside the job's time limit. The crisis classifier keeps its keyword backstop and its 6 s budget exactly as CM1 left them.
- **Builder allowlist hook:** the router accepts an allowlist per account and per bot, empty for now (MESH2 and MESH3 fill it).
- **Kinds of model:** text and embeddings route through OpenRouter in this block. Step 0 lists which speech, voice and image models OpenRouter serves; anything it doesn't serve keeps its current vendor, behind the same router interface.
- **Switch:** `MODEL_ROUTER_ENABLED`, off. With it off, every call takes today's path. Turn it on job by job.

**The call log (ally-be)**
- One row per model call: when, account, bot, conversation (ids only), job, model, provider, input and output tokens, cost, time taken, success or failure, fallback used, and the router version.
- **No prompt or reply text** in the log. Chat text stays where it lives today.
- It feeds the existing Ally admin Costs page, so costs by model and job show there.
- Kept 13 months. Indexed for "cost by bot this month" and "cost by job this week".

**The model check**
- Extend CM1's shutdown check to every model in the router table: daily, alert Ally 30 days before a shutdown date, and alert on a failure rate above a threshold (throttled, no message text in the alert).
- A model with a passed shutdown date can never be used. The router moves to the fallback and alerts.

**The test bench (Ally only)**
- A command that runs a candidate model on our standard sets and writes one table: the answer test set (about 300), the Hindi and Marathi answer cases, the crisis suite (all languages, 3 runs of 3), the reply check, and later the manager's request set.
- It measures quality, p50 and p95 time, cost per call, and failures, per job and per language.
- Results are kept with the date and model, so Stop 2 and every later model choice is made on our own numbers.

## 3. Step 0 — find out, then stop (read-only)

1. **Every model call** in ally-ai and ally-be: file, job, model, provider, time limit, and whether it has a registry row. Note any call that goes straight to a vendor.
2. **OpenRouter today:** which of our current models it serves; zero-data-retention routing and which providers support it per model; speech, voice, image and embedding models it serves; prices; rate limits; what happens when it's down. Use the live docs and say the date you checked.
3. **What changes in cost** if every call went through OpenRouter at today's volumes (the Costs page has them), including the 5.5% top-up fee.
4. **The plan:** files, the router table, the migration for the call log, how each job is switched on, how it's rolled back, and the risks.

Write `MESH1-STEP0.md`. **Stop.** <!-- docs-path-lint: planned -->

## 4. Tests

- Every job runs through the router with the switch on; with it off, today's path runs and the outputs match.
- A call without a job name, or one that bypasses the router, fails CI.
- OpenRouter forced down: answers use the fallback; the crisis keyword backstop still sends the crisis reply; the 6 s budget holds.
- A model with a shutdown date inside 30 days alerts; one past its date is never called.
- The call log has a row for every call, with no prompt or reply text (a test searches the log for a seeded phrase and finds nothing).
- The baseline: answer test set, crisis suite 3 of 3 in every language, and reply times no worse than before the switch.

## 5. Done when

- [ ] Step 0, the default models and the baseline approved
- [ ] Every Good Bots call through the router, job by job, behind `MODEL_ROUTER_ENABLED`
- [ ] Call log live, feeding the Costs page; model check alerts; the test bench runs and its first results are saved
- [ ] `CHUNK-MESH1-NOTES.md`, `PR-MESH1.md`, the Progress row; PR opened with `gh`, CI green. **Never merge.**
