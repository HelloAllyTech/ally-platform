# Chunk MESH3 — Recipe: a model for each part of the bot (14 Dec 2026)

> **Order changed on 14 Dec:** the whole mesh is built first (MESH1 → MESH5, then one launch), before the manager and the template phases. See `MODEL-MESH-PLAN.md` §1, which wins over the "When" line below. In short: MESH3 is built on today's bot parts, MESH4 goes into today's per-bot copilot (OX1), and MESH5 is built now with the wisdom setting starting on Propose.

> Part 3 of 5 of the model mesh (`MODEL-MESH-PLAN.md`). PRD piece 3, with its safety and existing-bot rules.
> Brief for Claude Code. Read `CONTEXT.md`, `MODEL-MESH-PLAN.md`, `TEMPLATE-ENGINE-DESIGN.md` and the notes of every TE1 phase merged so far, `CHUNK-MESH1-NOTES.md`, `CHUNK-MESH2-NOTES.md`, RX1's risk policy table and risk set, then this file.
> **When:** now, after MESH2 (merged 16 Dec), on today's bot parts. RL1, PR1 and FL1 come later and add parts to the same document. (Updated 16 Dec; the old line said after the TE1 phases.)
> **Where:** own worktree from up-to-date master, branch `feat/agents-v2-mesh3`, own database and ports, off Docker. ally-ai, ally-be and the admin web app. Tag commits `[MESH3]`.
> **Stops:** (1) Step 0, the count of bots and templates, and the plan; (2) the converter's dress rehearsal report before anything is switched on; (3) every new or changed text in `TEXTS-MESH3.md`, including the safety-model warning; (4) anything that changes a crisis reply or when it's sent.
> **Never relaxed:**
> - **The recipe is the TE1 bot document.** No second format.
> - Safety sits outside the recipe. The crisis floor, locked rules and masking can't be given a model, a limit or a cost tag that weakens them.
> - A weaker safety model needs a plain warning, a typed confirmation and a passing crisis suite in every language the bot uses. The manager never proposes one to save money.
> - Every existing bot behaves exactly as before after conversion.
> - The live bot never picks its own model. The builder's rules decide.

## 1. The outcome

A builder (through the manager or the screens) can say "use a cheaper model for small talk and the best one for eligibility questions", or "translate with a model that's good at Marathi", and see the cost of that choice. Each part of their bot has its own model, step limit, time limit and cost tag. Every existing bot is converted with no change in behaviour.

## 2. What to build

**Parts and their settings**
- The parts are the TE1 document's own: what it knows (knowledge sources), tables, steps, when → then rules, tools and abilities, memory, and checks (such as the reply check). Translation and tone are settings on the bot, with their own model.
- Each part can carry: **model** (from the allowlist), **step limit**, **time limit**, **cost tag** (shown to the builder as a plain estimate per reply), and **when it runs** (always, only for hard questions, only when asked). "Hard question" is decided in code from the reply check and the classifier, not by the model.
- A part with no setting uses the bot's default; the bot's default uses Ally's default for that job (MESH1's table).
- **Per-bot reply time limit**, set by the builder. When a recipe is set up to take longer, the visitor sees a "working on it" message first, in their language.

**Safety models**
- Ally sets the default crisis classifier and reply check models. They run on every message and are paid by the same account as the rest of the bot.
- Changing one to a model the test bench rates lower shows the plain warning, asks for a typed confirmation, runs the crisis suite on the new model in every language the bot uses, and shows the result **before** it can go live. A failed suite blocks it.

**Embeddings**
- Changing a bot's embedding model forces its knowledge to be read again. Show the cost first, then a progress screen; the bot keeps answering on the old index until the new one is ready.

**The converter**
- Turns every existing bot and template into a recipe that does exactly what it does today: same models, same limits, same behaviour.
- **Dress rehearsal:** convert a copy of everything, replay a sample of real past conversations and the full crisis suite on each converted bot, and compare replies and safety behaviour with the original. Any bot that doesn't match is listed with the reason and isn't converted until fixed.
- New powers are available to every builder without opting in. Nothing changes on a bot until its builder or the manager changes it.

**On screen: build into the parts layout (decided 15 Dec)**
- FX15's F8 rebuilds the edit screen as "a bot is a set of parts": a part list on the left, the open part on the right, with named slots `content`, `ai-and-cost` and `copilot` (see `chunk-fx15.md` F8 and `CHUNK-FX15-NOTES.md`). **Don't redesign the screen.** Fill the `ai-and-cost` slot of each part:
  - **Model** (Standard, or the chosen one), **when it runs**, **step and time limits**, and the **estimated cost per reply** in plain words ("about ₹0.15 a reply" or dollars, as MESH2 decided), dated.
  - **Change** opens the choices from the allowlist with price and test-bench score; picking one makes a change card (below).
  - The **Safety** part shows its models read-only with a lock; "Change" leads to the guarded path (warning, typed confirmation, crisis suite).
  - Bot-wide defaults (privacy level, default model, limits) stay in Settings → AI and costs from MESH2; a part with no setting says "Uses the bot's default".
- If F8 hasn't merged when MESH3 reaches its screens, build the `ai-and-cost` block as a standalone component with that slot's contract and tell Shehbaz; don't build a second layout.
- RL1 (template blueprint) may run beside MESH3 and touches the same bot document. RL1 owns the format; MESH3 adds the recipe fields to it. Agree the field names in each other's notes before either migrates.

**Change cards**
- A recipe change is a normal change card on the working copy (OX1), with the cost before and after per reply, and the before/after test. Live only on Publish.

## 3. Step 0 — find out, then stop (read-only)

1. **Count every bot and template** (live, paused, draft), by template and by the models they use today.
2. How the TE1 document stores each part today, and where model, limits and cost tag fit in it.
3. Which parts make model calls today, through which jobs in MESH1's router.
4. How the dress rehearsal can replay past conversations safely (no messages sent, no list writes, masked data).
5. The plan: schema change, converter, rehearsal, screens and texts, and how a bot is rolled back to its pre-recipe state.

Write `MESH3-STEP0.md`. **Stop.** <!-- docs-path-lint: planned -->

## 4. Tests

- The dress rehearsal: 100% of converted bots match their old replies and safety behaviour on the sample, or are listed and held back.
- A part with its own model uses it; a part without one falls back to the bot's default, then Ally's.
- A safety model swap to a weaker model can't go live without the typed confirmation and a passing crisis suite; a failing suite blocks it.
- The per-bot time limit holds; "working on it" appears when a recipe runs long.
- An embedding change shows its cost, re-reads knowledge, and the bot answers throughout.
- No recipe setting can turn off the crisis floor, a locked rule or masking (a test tries each).

## 5. Done when

- [ ] Step 0, the count and the plan approved; the dress rehearsal report approved
- [ ] Recipe settings on every TE1 part, safety-model guard, embedding re-read, converter; behind `MESH_RECIPE_ENABLED`, off
- [ ] Every existing bot converted with matching behaviour
- [ ] `CHUNK-MESH3-NOTES.md`, `PR-MESH3.md`, the Progress row; PR opened with `gh`, CI green. **Never merge.**
