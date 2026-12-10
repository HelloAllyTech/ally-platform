# TE1 phase 1 plan: tables, sentences and instructions (Stop 3, 10 Dec 2026)

> - Branch `feat/agents-v2-te1`.
> - Goes with `ENGINE-SPEC.md` (approved) and `ENGINE-SPEC-ADDENDUM.md` (sent with this).
> - After Stop 3: Stop 4 is the clickable mock (1440 and 390), Stop 5 is `TEXTS-TE1.md`. Then the build, one PR, never merged by me.

## 1. What phase 1 delivers

**Done by §2 at the end** (the brief's answer-desk set, with the Q2 changes):

| Template | What phase 1 adds to it |
|---|---|
| **Helpline and crisis support** (Mental-health practice was deleted on master, 10 Dec) | "Do you also book sessions?" setup question (adds Slots and Appointments). Sentences: one question at a time (where the counter's eval passes, A.8); when upset → helpline and support contacts first (A.1); after hours → say when it opens and offer a callback; never diagnose (reply check). Goal: callback (support, Gentle) |
| **Campaigns and urgent updates** | The *Current updates* view (end date today or later) that answers use first; the sentence "an update wins over older facts until its end date" |
| **Family and carers' support** | "When the carer mentions their own distress (upset) → support contacts first". Goal: callback (support) |
| **Staff and volunteer onboarding** (without the quiz) | "Answer from the guides only"; "when the guides don't cover it → add to Team questions and tell the named staff member" |
| **Partners and funders** | "New enquiry → tell the named contact"; "only figures the owner entered" (reply check). Goal: enquiry left (Gentle) |
| **Care team** | Moves to the format with no change. "A client at risk described → tell the clinical lead" stays MD1's crisis path, shown on "Here's what I'll do" as fixed, not as an editable sentence (crisis code untouched) |

- **Reach more communities**, **Mental-health practice** and **Staff handbook** were deleted on master by Good Bots (10 Dec). Reach more communities' two language sentences ship with every template.
- **All 21 built-ins (30 forms) move to the format with no behaviour change**, proved by the dry run (§4), on `ally_te1` and on your `ally_local`.
- **Every template** gains:
  - instructions at three levels;
  - its goal declared (addendum B.1);
  - "Here's what I'll do";
  - Put back;
  - the Stop 1 screen fixes.

**Not in phase 1** (later phases, unchanged):
- steps (2);
- clock whens, schedules, courses and approved messages (3);
- surveys (4);
- make your own, add-ons, save as template and Update available (5);
- export (6);
- the sorter (1b, after this).

§2 checks 8 (survives an update) and 9 (save, export, import) can only be run once phases 5 and 6 exist. The scorecard marks them "from phase 5/6" for phase 1's templates, and they are re-checked in full in phase 5, as the brief says.

## 2. Order of work (§20.10, with the additions)

Each step is a commit (`[TE1]`). Tests and lint run before each. The switches are off in production throughout (A.3).

| # | Step | Ships | Switch | Tests |
|---|---|---|---|---|
| 1 | **The format and `fromV1`** | `chatbot/blueprint/`: `Blueprint` types, `fromV1`/`toV1` (pure), goals declared, `npm run te1:blueprint-dry-run`. **Written and run for this Stop** (§4) | none: nothing reads it | 54 unit tests; the dry run |
| 2 | **Tables: kinds, formulas, summaries, views, People** | Migration `AddBlueprintBlocks` (§3). `FormulaService` (pure, registry functions `count_where` … `not`, §2 of the spec), summary columns, `collection_views`. People per assistant **created lazily** (§3.3). Every list read filters `kind = 'list'` (one helper, `listsOnly`). The Lists section shows formulas and views read-only | `ASSISTANT_SENTENCES_ENABLED` gates writes from conversations | formula purity and same-input-same-path; summary updates on a linked write; a person reads only their own People row; list reads never return a People table |
| 3 | **Sentences (assistant-wide, rule kinds only)** | Registry families `when` (message arrives, every reply, row added, row changed, column reaches, formula becomes true, **person upset**), `then` (phase 1 subset: limit questions, offer something else, ask for a detail, explain another way, end politely, hand over, tell staff, set a cell, show support contacts, pause kindly, stop offers), and `check` (reply checks). `assistant_sentences`; evaluation in `decide()` **after** crisis keywords, the access gate and BT1 (spec §6). Save lints: conflicts (§5.5), `upset-protective-only` (A.1), `anonymous-reveals` (A.6). The question counter and its eval (A.8). The **engine clock skeleton**: its own `'engine-1min'` tick, its own lock, a 40 s budget, and the crisis-alert test (A.5), with no clock whens yet | `ASSISTANT_SENTENCES_ENABLED` | the six safety-boundary cases (§11) as tests; the A.1, A.5, A.6 tests; the counter's eval report |
| 4 | **Instructions at three levels, and "See the prompt"** | Assistant (today's), skill (today's list line, now on the skill card), step (declared, used from phase 2). GR1 owner-text checks reused at save. "See the prompt" (Advanced): the assembled text with Ally's parts greyed and locked | none: wording only, as today | an instruction weakening safety is refused; a sentence wins over a disagreeing instruction and the owner is told |
| 5 | **"Here's what I'll do", Put back, the Lists section, and the three Stop 1 fixes** | `blueprintOf(chatbotId)` reads blocks back. "Here's what I'll do" in plain sentences, per skill, with goals and sentences. Put back per block and for the whole assistant (a change card, Undo). **Fixes:** the Skills section shows words, not `documents_only`/`en`; template hints say "Skills" (no "Tools"); after setup, "Here's what I'll do" opens with what the template added and what will happen later | none | read-back is true (property test: every block appears); Put back restores the exact block; 1440/390 axe |
| 6 | **The merge and the retirement** | `practice` → `helpline` (`meta.retired`, `replaced_by`), `languages` retired; "Do you also book sessions?" on Helpline; the two language sentences in the shared base; one suggested template per gallery tab (§16.4); `on_create_tab` moves from `startList.ts` into the manifest | none | assistants made from `practice` or `languages` install, show origin and upgrade exactly as before (dry-run plus a test); the Create tab shows the same templates minus the two, plus the suggested marks |
| 7 | **Suites and the scorecard** | Conversation suites for the 7 templates (§2.2 cases × en/hi/Hinglish, plus each sheet's lines, plus no-offer-when-upset), recorded replies in CI. `TE1-SCORECARD.md` rows | — | 0 hard fails |

**Size:** about 3–4 weeks of sessions. Step 3 is the largest.

## 3. Migrations

### 3.1 `1995600000000-AddBlueprintBlocks` (written; dry run in §4.2)

| Change | Existing rows |
|---|---|
| `collections.kind` (`list`/`content`/`people`/`enrolments`, default `list`, check constraint) | all `list` |
| `collection_fields.formula`, `summary`, `scale` (jsonb, nullable) | all null |
| `collection_views` (new) | none |
| `assistant_sentences` (new; `mode` `live`/`log_only` for A.7) | none |
| `sentence_firings` (new; unique `(sentence_id, occurrence_key)`; results `fired`/`would_send`/`skipped`/`capped`) | none |
| Provenance: `collections.settings.from` for each list a template install added, tagged `recorded_by` so `down` removes only what it wrote | one key added to `settings`; no other value changes |

`down` drops only what `up` added. `IF NOT EXISTS` throughout, so a second `up` is a no-op.

### 3.2 No other migration in phase 1

- **Goals** live in the working copy's config (`settings.goals`, through OX1's config registry), not a table.
- **Instructions** at the skill level are today's `collections.settings.instruction` (the list line). Step instructions arrive with steps.
- **SS1 state** (`metadata.session` → `procedure_runs`) is phase 2, with its own dry run (spec §13.3).

### 3.3 People, lazily (a change from spec §13.2 step 3)

The spec said "an empty People table per existing assistant" in the migration. **Changed:**
- The People table is created the first time something needs it: a sentence or column that reads or writes a person's row, or the owner opening People.
- Contacts are linked lazily too: a contact with no row reads as a row with only the fixed read-through columns.

Why:
- it writes nothing for the many assistants that never use it;
- no backfill over `chatbot_contacts`;
- a People table can't appear in any list screen or agent tool before the `kind = 'list'` filter is everywhere.

It uses the reserved key `_people`. List keys starting with `_` are refused for owners from step 2 (no existing list starts with `_`: checked in the dry run).

## 4. Dry runs, done for this Stop (on my own database, `ally_te1`)

### 4.1 Blueprint: `npm run te1:blueprint-dry-run`

Every built-in (sessions off and on), every published staff version, and every install:
- **Templates:** 42 checked (33 built-ins, 9 session versions), **42 unchanged through the blueprint, 0 not**.
- **Install plans compared:** 85: no answers, every answer (every `only_if` list), and each install's recorded answers. All identical: lists, abilities, lines, entries, options, facts, helpline, care-team settings, pack, languages, channels, checkups.
- **Assistants with an install:** 1 (my test helpline). Same plan; its list is as installed, not changed by the owner.
- **Privacy** (Q3): the 9 guided sessions (sessions on) and the pulse are anonymous; everything else per person.
- **Goals:** as in addendum B.1. Every declared goal names a list a person can add to (a test).

Proof it can fail: a test rewrites a skill's line and drops a setup question, and both are caught.

### 4.2 Migration: up, up again, down (a copy of `ally_te1`)

| Check | Result |
|---|---|
| `up` | ok (7 ms); 1 list `kind = list`; its provenance written `{template: helpline, version: null, block: table:callback_requests}`; 3 new tables |
| `up` again | ok, no change (idempotent) |
| `down` | ok |
| Schema after `down` vs before | **identical** (`pg_dump -s`, ignoring pg_dump's random `\restrict` token) |
| `collections` data after `down` vs before | **identical** (md5 of every row's id and settings) |

### 4.3 Your local data (`ally_local`)

Rule 0 says this work doesn't touch the main checkout's database, so I haven't run either dry run there. Both are read-only and you can run them yourself from the worktree, pointed at `ally_local`:

```bash
cd ../ally-platform-te1/ally-be
DB_PORT=5477 DB_DATABASE=ally_local npm run te1:blueprint-dry-run
```

The blueprint dry run opens a read-only connection (`default_transaction_read_only=on`). The migration dry run needs a copy (`createdb -T ally_local ally_local_te1`), which I can do if you want me to touch that database.

## 5. Code map (new and changed)

| Where | What |
|---|---|
| `ally-be/src/chatbot/blueprint/` | `blueprint.types.ts`, `from-v1.ts`, `goals.ts`, `blueprint-dry-run.ts`, `blueprint-of.ts` (step 5), tests |
| `ally-be/src/chatbot/registry/` | registry entries, families, lints (steps 2–3) |
| `ally-be/src/chatbot/tables/` | `formula.service.ts` (pure), views, People (lazy) (step 2) |
| `ally-be/src/chatbot/sentences/` | sentence store, evaluator in `decide()`, reply checks, question counter and eval, the engine clock (step 3) |
| `ally-be/src/chatbot/engine/chatbot-engine.service.ts` | one call after BT1, under `ASSISTANT_SENTENCES_ENABLED`; nothing before the crisis keywords or the access gate changes |
| `ally-be/src/scheduler/service/scheduled-task-runner.service.ts` | the `'engine-1min'` tick (its own `@Cron`, its own lock) |
| `ally-be/src/chatbot/safety/switches.ts` | the two switches, off unless `'true'` |
| `ally-be/src/chatbot/templates/templates.ts` | Helpline's new question; `practice`/`languages` retired (step 6) |
| `ally-web/apps/ally-admin-dashboard/src/pages/AssistantHome/` | "Here's what I'll do", Skills fixes, goal setting, sentences on skill cards, instructions, See the prompt, Put back (steps 4–5) |
| `ally-web/.../Onboarding/flow/startList.ts` | `FOR_PROFIT`/`NOT_A_START` replaced by the manifest's `on_create_tab` (step 6) |
| ally-ai | the turn's classifier gains `interest` and `declined` labels for phase 2. **Phase 1: no ally-ai change** except the prompt's reply-check rewrite instruction, through the Skills Store (a new prompt version, not a code change) |

**Crisis code is untouched:** `chatbot/safety/crisis-*`, the keyword rules, the classifier and `withSessionAfterCrisis` are read, never edited. The `upset` level is read from the classifier's existing result.

## 6. Stops after this one

- **Stop 4, the mock (1440 and 390):**
  - "Here's what I'll do" after setup;
  - the Skills section with words, goals and sentences;
  - a sentence with blanks and its save lints;
  - the three instruction levels and See the prompt;
  - Put back;
  - the Helpline setup with "Do you also book sessions?";
  - the Create tab with suggested marks;
  - Tables with a formula and a view;
  - People (empty state).
- **Stop 5, `TEXTS-TE1.md`:** every string above, plus the privacy lines (§12), the course-end line (A.4) and the lint messages, in en, hi and Hinglish where a person sees them.

## 7. Open questions for Stop 3

1. **People lazily** (§3.3) instead of a table per assistant in the migration. Recommend: lazily.
2. **The sorter replaces the fact learner** (addendum C.11.1). Recommend: replace.
3. **Your five sites and five documents** for phase 1b (C.10). Or I propose public ones.
4. **The question counter below its bar** in a language: "one question at a time" stays soft there (an instruction plus a rewrite, never a cut) until it passes. Recommend: yes.
5. **§2 checks 8 and 9** for phase 1's templates are marked "from phase 5/6" and re-checked then. Recommend: yes, as the brief's phase 5 says.
6. **A pre-existing test failure** on this branch's base: `migration-timestamps.spec.ts` (the watermark check). Master fixed it after I branched (`b74a8a78a`). I'll merge master into the branch at the start of the build; it isn't caused by TE1.

## 8. Fitting with Good Bots' levers and recipes (merged 10 Dec)

Good Bots (phases 1–5, merged today) describes every way to change a bot as a **lever** (83, in `assistant-copilot/levers`) and names behaviours as **recipes** (8, in `assistant-copilot/recipes`). TE1 builds on them rather than beside them:

| TE1 block | Good Bots lever it is | How |
|---|---|---|
| Tables, formulas, views | `lists` (actions) | A registry `column` / `formula_fn` entry names `lever: 'lists'`, so History, the copilot's `propose_changes` and the form pane describe it the same way |
| People | `people` (running) | Its first real content: the person's row |
| When → then sentences | `own_rules` (answers), `follow_ups` and `reminders` (conversations) | Rule kinds are `own_rules`; "nothing for N hours" is `follow_ups`; date and schedule whens (phase 3) are `reminders` |
| Instructions, three levels | `instructions` | Skill and step levels are new places of the same lever |
| Procedures (phase 2) | `session_steps` | A session script is already the first procedure |
| Goals | **new lever `goal`** (actions, planned → live in phase 1 step 3) | Registered in the catalogue in phase 1 |
| Reply checks | `safety_rules` / `own_rules` | |

- **A recipe is a named set of blueprint blocks.** A blueprint keeps the template's `recipes`, and Templates admin's publish checks keep working unchanged.
  - When a TE1 block makes a waiting recipe possible, phase 1 marks the lever live and the recipe stops waiting, in the same PR. For example, `check_in_tomorrow` waits for follow-ups, which arrive with phase 3's clock.
- The copilot keeps reaching levers through `read_recipes` and `propose_changes`. TE1's registry gives each new lever its tool entry (spec §2), so there is one way per lever, as Good Bots phase 2 requires.
- **One question for Shehbaz:** Good Bots deleted the business templates and Practice. Is Helpline's "Do you also book sessions?" (Q2) still wanted? It adds Slots and Appointments to Helpline, the only booking path left in a built-in.
