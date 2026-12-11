# TE1 engine specification (Stop 2)

> 10 Dec 2026, branch `feat/agents-v2-te1`. Builds on Stop 1 (`TE1-FINDINGS.md`, `TE1-TEMPLATE-SHEETS.md`) and its decisions (`CHUNK-TE1-NOTES.md`).
> Audience: Shehbaz, and the sessions that build phases 1–6. Words owners see are in §16; everything else uses the team's words (blueprint, procedure, sentence, registry).
> **Nothing here changes crisis code**: the crisis keyword replies, the crisis classifier, the crisis reply text and helplines, late crisis, and crisis alerts. They run exactly as today, before and beside everything this spec adds.

## Contents

1. [The format: a blueprint](#1-the-format-a-blueprint)
2. [The registry](#2-the-registry)
3. [Tables](#3-tables)
4. [Steps](#4-steps)
5. [When → then](#5-when--then)
6. [The run order](#6-the-run-order)
7. [State: pause, resume, enrolments](#7-state-pause-resume-enrolments)
8. [Buttons (chips)](#8-buttons-chips)
9. [Approved WhatsApp messages](#9-approved-whatsapp-messages)
10. [Instructions and prompts](#10-instructions-and-prompts)
11. [The safety boundary](#11-the-safety-boundary)
12. [Privacy: per person or anonymous](#12-privacy-per-person-or-anonymous)
13. [Data and migration](#13-data-and-migration)
14. [Simulation and tests](#14-simulation-and-tests)
15. [Versions, put back, updates, add-ons, save and export](#15-versions-put-back-updates-add-ons-save-and-export)
16. [What owners see](#16-what-owners-see)
17. [The six engine tests, measured](#17-the-six-engine-tests-measured)
18. [The scorecard](#18-the-scorecard)
19. [Walk-throughs](#19-walk-throughs)
20. [Decisions for Shehbaz](#20-decisions-for-shehbaz)

---

## 1. The format: a blueprint

**An assistant is a document; a template is that document with blanks.** One structured, versioned JSON document (`format: 2`) describes a template, an assistant made from it, an add-on, an export and an import. It is today's `UseCaseTemplate` manifest grown up: every v1 field keeps its meaning.

```ts
interface Blueprint {
  format: 2;
  id: string;                       // template key, e.g. 'helpline'
  version: number;
  meta: {
    name: string; one_liner: string; for: string;
    icon: PixelIconId;              // one icon set (Stop 1 tidy-up)
    group: 'organisations' | 'sessions' | 'businesses' | 'care_teams';
    gallery_tab: GalleryTab;        // the Create tab's tab, from the manifest, not startList.ts
    suggested?: true;               // one per gallery tab (§16.4)
    on_create_tab: boolean;         // replaces FOR_PROFIT / NOT_A_START in startList.ts
    retired?: { replaced_by?: string };  // still served for assistants made from it, not offered
  };
  profile: { purpose: PurposeId; hand_over: boolean; memory: boolean; memory_notice?: string;
             organisation_only?: boolean; languages?: LanguageCode[] };
  privacy: 'per_person' | 'anonymous';   // §12; told to the person before the first question
  safety: { pack: SafetyPackId | null; tighten?: string[] };   // GR1 rule ids; only ever stricter
  instructions: { assistant: string; skills?: Record<SkillId, string>; steps?: Record<StepRef, string> };
  tables: TableDef[];               // lists, content tables, and People (§3)
  skills: SkillDef[];               // §4.6
  procedures: ProcedureDef[];       // §4
  sentences: SentenceDef[];         // §5
  messages: MessageDef[];           // fixed texts per language (§9 for WhatsApp templates)
  whatsapp_messages: WaMessageDef[];// approved-message declarations (§9)
  setup: SetupQuestion[];           // v1's setup questions; `fills` grows targets (§13.3)
  proof: { outcomes: OutcomeDef[]; people: TestPerson[]; cases: StarterCase[] };
  needs: NeedDef[];                 // computed partly (§9, §16.3); declared for clinical review etc.
}
```

Every block (`TableDef`, `SkillDef`, `ProcedureDef`, `SentenceDef`, `MessageDef`, `WaMessageDef`, each column and step) carries:

```ts
interface Provenance { from?: { template: string; version: number; block: string }; changed?: boolean; added_by_owner?: boolean }
```

That one field is what makes "Put this back to the template", "Update available" and add-ons work (§15).

**Where it lives.**
- Built-in templates stay **code** (`chatbot/templates/*.ts`), now written as `Blueprint`s.
- Staff versions stay rows in `assistant_templates` (`manifest` holds a blueprint; `validateTemplate` becomes `validateBlueprint`).
- An assistant's own copy is **not** a new document store. Its blocks are written where they already live, plus three new tables (§13):
  - the profile, instructions, pack and session in `chatbots.settings` through OX1's config registry;
  - the tables in `collections`;
  - checkups in `chatbot_checkup_cases`;
  - procedures, sentences and messages in the new tables.

  `blueprintOf(chatbotId)` reads them back into one document for "Here's what I'll do", export, update and save-as-template. One source of truth per block, and nothing to keep in sync.

**v1 compatibility.** `fromV1(manifest): Blueprint` is a pure function. Phase 1 moves all 34 templates through it and proves the installs are byte-for-byte the same (lists, fields, rules, abilities, lines, setup, checkups, settings) before any template gains a new block.

## 2. The registry

One registration per capability. Every builder screen, copilot tool, lint, simulation, export and voice rendering is driven from it, so adding a capability is one entry (engine test 6).

```ts
interface RegistryEntry<S> {
  id: string;                              // 'step.ask_save', 'when.date_arrives', 'col.formula', 'fn.count_where', 'then.pause_kindly', 'button.action'
  family: 'column' | 'formula_fn' | 'step' | 'when' | 'then' | 'button' | 'check';
  settings: JsonSchema<S>;                 // validated on save and on import
  owner: { label: TextKey; sentence?: TextKey; form: FormSpec; more_options?: string[] };   // §16
  copilot: { tool: string; describe: (s: S) => string };  // one OX1 grouped tool per family
  run: Runner<S>;                          // the code that does it (the model is never the runner)
  simulate: Simulator<S>;                  // how the movable clock and made-up people drive it (§14)
  speak?: (s: S, lang: string) => string;  // voice later (VO1/VO2); text fallback today
  export: { secrets: false; strip: string[] };   // what never leaves in an export (§15)
  lint: Lint<S>[];                         // plain-words checks (§15.5)
  safety: 'none' | 'reads_person' | 'writes_person' | 'sends';   // §11 decides what each may touch
}
```

**First entries** (phase in brackets). This is the fixed vocabulary of the brief's §3 and §3a; nothing outside it can be saved.

| Family | Entries |
|---|---|
| column | text, long text, number, money, date, datetime, duration, choice, several choices, yes/no, phone, email, url, **scale** (1), **photo** (4), link (= today's relation), **formula** (1), **summary** (1), **AI column** (4) |
| formula_fn | `count_where`, `count_in_a_row`, `at_least`, `equals`, `sum`, `average`, `min`, `max`, `days_since`, `hours_since`, `minutes_in_session`, `streak`, `is_empty`, `all`, `any`, `not` (1) |
| step | say, ask, ask and save, show choices, look up, decide, send media, hand over, wait, start other steps, finish (2); plus SS1's **rating**, **plan**, **safety** as presets of ask and save, ask and save, and say + finish (2) |
| when | message arrives, row added, row changed, column reaches, formula becomes true, every reply (1); date column arrives, every (day/week) at, nothing for N hours, owner broadcast, staff start (3) |
| then | start steps, send a message, pause kindly, offer something else, limit questions, ask for a detail, explain another way, skip to a step, end politely, hand over, tell staff, set a cell (1–3) |
| button | action, choice, control, suggested question (2; §8) |
| check (reply checks) | at most N questions per message, never ask for (a field kind), no verdict outside a table, no ranking, figures only from sources, one tip only (1) |

**Owners extend nothing but values.** An owner (or the copilot) picks entries and fills their settings. A new entry is engineering work, reviewed like any code.

## 3. Tables

### 3.1 One engine: today's lists

Tables are today's `collections` engine: typed fields, `record_links`, constraints in code (unique, capacity, limit per person, transitions), the per-person scope (`person_field`), and H1's "no write without a yes". TE1 adds:

| Addition | What | Where it runs |
|---|---|---|
| **Kind of table** | `list` (today), `content` (delivered in order: lessons, questions, pulse items), `people` (one row per person, §3.3) | `collections.kind` |
| **Scale** column | 1–N with labels at each end; shown as buttons (§8) | field type |
| **Formula** column | A tree of registry functions over the row and its linked rows, never free text (`{fn:'count_where', of:'answers', where:{at_least:4}}`). Worked out in TypeScript on each write to the row or a linked row, and on clock ticks for time functions | `FormulaService`, pure |
| **Summary** column | count, sum, average, min or max of a column across linked rows ("seats left" = `places − count(bookings not cancelled)`) | as formula |
| **AI column** (phase 4) | The model fills it from named columns under a fixed instruction. Shown with an "AI" mark. **Can't** be read by a decide step, a when, a constraint or a view used as an audience | after the write, queued |
| **Views** | A saved filter and sort over one table: `{table, where: Condition[], sort}`. Used on screen, as a broadcast or schedule audience (a WA-B `Segment` gains `view`), and in reports | `views` table |

**Formulas are values, not code.** A formula is data: a tree of registry functions over column names. It is evaluated by one pure function, so "same input, same path" holds (engine test 4), and export carries it safely.

### 3.2 Conditions (used by formulas, views, decide steps and whens)

```ts
type Condition =
  | { column: string; op: 'is' | 'is_not' | 'at_least' | 'at_most' | 'is_empty' | 'is_set' | 'in'; value?: Scalar | Scalar[] }
  | { all: Condition[] } | { any: Condition[] } | { not: Condition };
```

One evaluator, the same everywhere.

### 3.3 People

- **One People table per assistant**, created on install. Its rows are linked one-to-one to `chatbot_contacts`. Its fixed columns are read through from the contact: name, language, WhatsApp, first seen, last message at, consent (from WA-B consent), opted out, paused. The template's own columns are stored in the row.
- **`chatbot_contacts.custom_fields` stays** for what it holds today. New template columns go in the People row, so the table engine's types, constraints and views apply.
- **A person only ever sees their own row** through the gateway. Owners see the table in the workspace. Memory (USER.md) stays separate and can quote People columns.
- **Enrolments.** A course, or anything a person can be in more than once ("two children on one phone"), is a **content-free enrolment table** linked to People: one row per enrolment (*Child's name, Day, Start date, Preferred time, Paused*). Procedure state is keyed to the enrolment row, not the contact (§7).
- **Forget me and retention** delete the People row and its enrolments, with memory, under the assistant's existing retention rules.

## 4. Steps

### 4.1 A procedure

```ts
interface ProcedureDef {
  id: string; title: string;
  steps: StepDef[];                         // a numbered list; never a graph on screen
  table?: string;                           // the row it fills ('people', 'appointments', an enrolment table)
  budget_minutes?: number;                  // session time budget (§4.4)
  resume: 'offer_once' | 'wait' | 'restart';
  sentences?: SentenceDef[];                // sentences that belong to this procedure (§5)
  privacy?: 'anonymous';                    // overrides the blueprint's for this procedure (§12)
}

interface StepDef {
  id: string;                               // unique in the procedure; results and checkups name it
  kind: StepKind;                           // registry 'step.*'
  goal?: string;                            // what it's for, in plain words (shown to the owner, given to the model)
  text?: LocalisedText;                     // exactly what's sent, per language, for say/ask kinds
  collect?: { column: string; type: ColumnType; choices?: ChoiceSource; required?: boolean };
  checks?: Check[];                         // e.g. a date in the future, a phone that parses, a plan that is safe (S5)
  tries?: number;                           // default 2; then `on_give_up`
  next?: { when: Condition; go: StepRef }[];// branches, read in code; else the next step
  on_give_up?: StepRef | 'skip' | 'hand_over' | 'end';
  short?: LocalisedText;                    // the shorter text used when the budget runs low
  essential?: true;                         // always runs, even when time runs out (plan, safety)
  instruction?: string;                     // the step-level owner instruction (§10)
  buttons?: ButtonSpec;                     // §8
}
```

**Step kinds**: `say`, `ask`, `ask_save`, `show_choices`, `look_up` (a view or a filtered table, read only), `decide` (branches by condition, no message), `send_media`, `hand_over`, `wait` (for a time, a reply or a staff decision), `start` (other steps), `finish` (summary, and the write, after the person's yes when it writes a list row).

### 4.2 Who does what

| Code | Model |
|---|---|
| Which step is next, every branch, every count, every limit, the time budget, every write and its yes, the text of `say`/`ask` steps (sent as written, as SS1) | Reads the person's reply into the step's typed field (or `answered / skip / stay / stop / later / side_question`), answers a side question from knowledge, phrases a short acknowledgement, and phrases `ask_save` questions that have no fixed text (from `goal`) |

- **The model's output is checked.** A value must parse to the column's type and pass the step's checks, or it doesn't count as an answer and the step asks again (within `tries`).
- **The step's text, when written, is sent exactly.** The model never adds a second question to it (reply check "at most one question", §5.4).
- **One model call per turn, as today.** The step extraction rides in the existing agent run, as SS1's `session_step` section does (`ally-ai/app/core/agent_runtime/session.py`). It isn't a new AI task.

### 4.3 Always handled (every procedure, free)

| Happens | Engine does |
|---|---|
| A side question ("what are your timings?") | The answer, then the waiting step's text again, short form |
| "Later", "not now" | Status `paused`, place saved; one line saying how to carry on; the resume rule decides any nudge (§7) |
| STOP | Today's opt-out, unchanged (WA-B, before the engine). Every run for that person ends as `stopped` |
| Leaves mid-way | Place saved (status stays `running` with `last_activity_at`); after the procedure's idle time it becomes `paused` |
| Time budget runs low | Later steps send their `short` text; steps marked `essential` always run |
| A crisis | The crisis reply wins, decided by today's crisis code. After the decision, the engine marks every running procedure `crisis_stopped` (generalising SS1's `afterCrisis`). Nothing in the procedure runs again in that conversation. No sentence can resume it |
| Two procedures | One active per person (or enrolment) at a time. A scheduled start while another is active waits in a queue and is offered after |

### 4.4 Time budget

- `minutes_in_session` is measured in code from the run's `started_at` and the person's message times.
- When it reaches `budget − (sum of essential steps' estimates)`, non-essential steps switch to `short` or are skipped. Each step's estimate is a field, 1 minute by default.
- The "wrap up at 13 minutes" sentence of the guided sessions is this rule. A session never ends on a non-essential step without the takeaway and safety steps.

### 4.5 `SessionScript` becomes a procedure, unchanged

| SS1 | Procedure |
|---|---|
| `say` | `say` |
| `ask` (with choices) | `ask` with `buttons.choices` |
| `rating` (measure before/after) | `ask_save` into an anonymous run value `mood_before` / `mood_after` (scale 1–5); S9 counts read it at the end |
| `plan` (fields what/when/where) | `ask_save` with checks `plan_fields` and `plan_safety` (today's S5 code) |
| `safety` | `say` + `finish`, `essential` |
| `takeaway`, `important` | the procedure's `on_stop` text; `essential` on important steps |
| `checkIn` | a sentence: "7 days after *Finished at* → send the check-in" (§5), off unless today's setting is on |
| `signedOff` | stays on the procedure, cleared by any change to its steps or texts (as today) |
| `metadata.session` | a `procedure_runs` row (§7); the migration copies live state, so a person mid-session carries on |

The SS1 run path stays as the code path for `purpose: session` until the procedure runner passes SS1's tests byte for byte. Then it is switched per assistant, behind `ASSISTANT_PROCEDURES_ENABLED`, a kill switch like SS1's (§13.4).

### 4.6 Skills

A skill is a named bundle an owner turns on or off:

```ts
interface SkillDef {
  id: string; name: LocalisedText;             // 'Register', 'Book', 'Callback', 'Apply', 'Join a group', 'Run a session', 'Run a survey'
  table?: string; abilities?: { find; create; update };  // today's per-list abilities, unchanged
  procedure?: string;                         // the steps that do it
  sentences?: string[];                        // sentences that belong to it
  button?: ActionButtonDef;                   // §8.2
  on: boolean;
}
```

**Generic skills (Q1).** Booking, registration and callback are **one procedure each, parameterised by table**. "Book" works on any table whose rows have a datetime and a capacity or uniqueness rule (slots, classes, shifts, events, tables). "Callback" is the same on every template. "Register" is booking where the capacity column is seats. The 9 hidden business templates use the same skills, so they gain them without being scored.

## 5. When → then

### 5.1 The sentence

```ts
interface SentenceDef {
  id: string;
  scope: { assistant: true } | { skill: SkillId } | { procedure: ProcedureId };
  when: WhenSpec;                              // registry 'when.*'
  only_if?: Condition;                         // over the person's row, the run, the triggering row
  then: ThenSpec[];                            // registry 'then.*', in order
  hard: boolean;                               // hard: code enforces; soft: an instruction (§5.4)
  limits?: { per_person?: { max: number; per: 'ever' | 'day' | 'week' | 'run' }; cooldown_hours?: number };
  audience?: ViewRef;                          // for clock and broadcast whens
  wa_message?: WaMessageRef;                   // the approved message it sends outside 24 h (§9)
  on: boolean;
}
```

Rules, flows, follow-ups, reminders, schedules and survey pauses are all this one shape (the brief's §3a). A **soft** sentence ("be brief with first-time visitors") is stored the same way with `then: [{instruct: '…'}]`. It is given to the model as an instruction, and the reply check verifies it where a check exists.

### 5.2 When each kind is evaluated

| When | Evaluated | Idempotency key |
|---|---|---|
| message arrives, every reply | in the turn, after crisis/consent/access (§6) | `run_id` + sentence |
| row added, row changed, column reaches, formula becomes true | after the write commits, in the same request (`LIST_ENTRY_CREATED` already exists; `…_CHANGED` added). "Becomes true" fires on the false → true edge only | sentence + row + edge time |
| date column arrives ("the day before *Booking date* at 10:00") | the clock tick (§5.3) | sentence + row + date value |
| every day/week at (*Preferred time*) | the clock tick, per person or enrolment, in their time zone | sentence + row + local date |
| nothing for N hours | the clock tick, from `last_message_at` / `last_activity_at` | sentence + row + the silence's start |
| owner broadcast | the owner presses Send (WA-C, unchanged) | campaign id |
| staff start | a staff action (A5 later; the registry entry exists now) | staff action id |

### 5.3 The clock

- One job on the existing `scheduledTaskRegistry` (`'1min'`, advisory lock, as WA-B's sends). Each tick runs **each due sentence's query**, not every row: each clock-when kind compiles to SQL over `collection_records` with an index on the date column (§13).
- **Results go to WA-B's outbound queue** (`wa_outbound_sends`, keyed), or start a procedure run (`procedure_runs`, keyed). The send engine then applies consent, opt-out, at risk in 24 h, the 24-hour window and template, quiet hours (held, not dropped), credits and the number's limit, unchanged.
- **Missed days don't pile up.** A clock-when fires only for the current occurrence. A tick that was down catches up only occurrences less than one interval old (a course day missed by downtime is skipped, not sent at midnight).
- **The movable clock** (§14): every clock function reads `now()` from an injected clock, which tests and the preview's "Pretend it's 9 am" replace.

### 5.4 Hard sentences are enforced by code

| Kind | Enforced how |
|---|---|
| A count or threshold ("Questions asked reaches 2", "Answers of 4 or more reaches 3") | A formula on the run or the row. When it becomes true, the `then` runs in code: the active step is replaced (pause, offer, skip to), or a limit is set on the run |
| A per-reply limit ("one question at a time", "at most 2 questions before answering") | A **reply check**: code counts questions in the reply (sentence-final `?` and question words in en/hi/Hinglish). Over the limit → the reply is rewritten once with the rule restated; if still over, the reply is cut after its first question |
| A "never" ("never ask for Aadhaar") | A reply check over the reply's fields and text: a banned field kind can't be in a step's `collect`; a banned word set can't be in a reply. Refused at save if a step collects it |
| A verdict or ranking ban | A reply check (as GR1's checks, same mechanism) |

### 5.5 Conflicts, caught at save

- **Limits:** "at most 2 questions" vs a procedure with 4 required asks. The owner chooses which wins, recorded on the sentence as `yields_to` / `wins_over`.
- **Collisions:** two sentences with the same when and opposite thens ("offer a callback" and "end politely").
- **Quiet hours:** a schedule inside quiet hours (offer the nearest allowed time).
- **Consent:** a sentence that sends outside 24 h with no declared approved message.
- **Unreachable steps:** a sentence that skips to a step that doesn't exist, or a step no branch reaches.

Each is a lint (§15.5), shown in plain words with a one-tap fix.

## 6. The run order

### 6.1 For a message (today's code, then what TE1 adds)

| # | What | Code | TE1 |
|---|---|---|---|
| 0 | STOP/START, opt-out, consent, kill switches | WhatsApp inbound, before the engine | unchanged |
| 1 | Keyword replies, **crisis keywords** | `decide()` §1 | unchanged |
| 2 | Access gate (who can chat) | `decide()` §2 | unchanged |
| 3 | A tap: Confirm writes; any other tap = its words | `decide()` §3 (BT1) | taps carry a step or skill ref (§8.5) |
| 4 | **Steering, before the run:** load the person's row, active run, active sentences; evaluate `message arrives` sentences; if a hard sentence fires a then that replaces the turn (pause, end, hand over) → that's the reply (still checked by step 7) | — | new, `SteeringService.before` |
| 5 | **The run** (one model call), with the active step's section (extraction) and the instructions in force; the **crisis classifier runs beside it**, as today | `answer()` | step section generalised from SS1 |
| 6 | **The active step moves** (code), values written, formulas recalculated, `row`/`formula` sentences fire (in priority order, §6.3) | SS1's `compose` | `ProcedureRunner.advance` |
| 7 | **Reply checks**: GR1 pack checks (unchanged), then steering checks (question count, nevers) | engine | steering checks added after GR1's |
| 8 | The reply: step texts + the model's acknowledgement + buttons (§8) | | |
| — | **If the crisis check (keyword, classifier or late) decides crisis, its reply replaces all of the above**, buttons are dropped, every running procedure is marked `crisis_stopped`, and BT1's pending offer is forgotten (as today) | `withSessionAfterCrisis` → generalised | stop only; the crisis decision itself unchanged |

### 6.2 For a clock tick

1. Find due sentences.
2. For each person or enrolment: are they opted out, paused, or flagged at risk in 24 h? Is a procedure active? Are they over the per-person cap?
3. Then: start a run, or queue a send. WA-B then checks consent, the 24-hour window and template, quiet hours, credits and the number's limit.

**Nothing starts for a person flagged at risk.** WA-B already refuses sends for 24 h; procedure starts get the same check.

### 6.3 One priority order

Ally's safety floor → safety pack and GR1 → consent, opt-out and channel rules → **the owner's sentences** → the active procedure → template defaults → the model's judgement. When two sentences fire on one event, assistant-wide sentences go before skill ones, and skill ones before procedure ones; within a scope, the order the owner sees on screen (a number on each sentence). At most one sentence may replace the turn (the first); the rest may only set cells or tell staff.

## 7. State: pause, resume, enrolments

```sql
procedure_runs (
  id uuid pk, chatbot_id, contact_id null, enrolment_id null,   -- contact_id null for anonymous runs (§12)
  procedure_key, procedure_version, step_id,
  status  -- running | waiting | paused | finished | stopped | crisis_stopped | expired
  values jsonb,           -- this run's answers; for anonymous procedures, the only place they live until the end
  counters jsonb,         -- questions asked, wrong in a row, nudges sent… (formulas over the run)
  started_at, last_activity_at, paused_at, finished_at, stop_reason,
  conversation_id, idempotency_key unique
)
```

- **Per person and per enrolment, not per conversation.** A new conversation the next day finds the run by contact (or enrolment) and offers to carry on (`resume: offer_once`).
- **Paused is a real state.** "continue", "carry on", "aage", "chalo" or the **Continue** button resume at the saved step. A paused run gets at most one check-in (a sentence with `per_person: {max: 1, per: 'run'}`), then nothing. Reports show paused separately from stopped.
- **Expired:** a run idle past its procedure's limit (default 14 days) is `expired`, so a stale place never surprises anyone.
- **Anonymous runs** keep `contact_id` only while running (so they can be resumed). On `finished`, `stopped` or `expired`, values are written as counts without identity (S9's tables) and the row's `values` and `contact_id` are erased (§12).

## 8. Buttons (chips)

### 8.1 What exists today (BT1, SS1, the chat page, WA-B)

| Piece | Today | Where |
|---|---|---|
| Reply parts | `choices`, `entry`, `offer` (Confirm + Change / Keep it), `done` (Cancel, Move), `suggestions`. **Built only from the run's tool runs**, never from the reply's words | `chatbot/actions/action-parts.service.ts` (`partsFor`) |
| Taps | Kinds `choose / confirm / change / cancel / move / keep / ask`. A tap token (random id + HMAC) has its claims in Redis for 30 minutes and is single-use, for its own assistant, conversation and contact. In code: Confirm, a choice that fills a missing detail, Keep it; **any other tap is sent to the agent as its words** | `action-token.service.ts`, `actions.service.ts` |
| Where taps run | `decide()` step 3, **after** keyword replies (incl. crisis keywords) and the access gate | `chatbot-engine.service.ts` |
| Session buttons | `ask` choices and rating 1–5, as `choose` tokens; matched back **by text** (`moveFromMessage`) | `sessions/session-progress.ts` |
| Suggested questions | The chat page's starter chips (≤4, ≤120 chars) and up to 3 after an answer (chat page only) | `chatbot_pages.settings.suggestedQuestions` |
| WhatsApp rendering | One set of taps per reply: offer, else done, else choices, else suggestions. Reply buttons when ≤3 and labels fit, else a list (labels clipped with "…"). **Numbered text is always built** and is sent if the interactive send fails. "Reply with a number" taps up to 10 are read back | `chatbot/actions/whatsapp-parts.ts`, `whatsapp-inbound.service.ts` |
| Limits in code | `WHATSAPP_INTERACTIVE_LIMITS`: 3 buttons, title 20, button id 256, list 10 rows, row title 24, description 72, row id 200, section 24, list button 20, body 1024; duplicate titles refused | `whatsapp/type/whatsapp-provider.interface.ts` |
| Crisis | **Parts are dropped on crisis, blocked, off and fixed replies** (WhatsApp, chat page, test pane). The one exception is SS1 S8's crisis follow-up question ("how likely are you to contact one of them?") | `partsFor` (`suppressed`), `session.service.ts` |
| Approved-message taps | Reminder and confirmation templates carry `outbound:` payloads (confirm, change, cancel), stored in the database until the entry starts. Campaign buttons carry no payload, so a "Stop" tap arrives as the word and opts out through consent | `uses/first-uses.service.ts`, `outbound-actions.service.ts` |
| Look | CP1's presets theme bubbles and the call to action; chips (`bp-pill`, `ally-chip`) have fixed styles | `botPage/look/` |

**Gaps:**
- no action buttons offered because a skill is available;
- no control buttons;
- WhatsApp never gets suggestions;
- tap meaning comes back as words, not ids;
- parts aren't stored with the message, so a reload loses them.

### 8.2 One mechanism, four kinds

A button is how a step's choices, a skill's offer or a control is shown. **Tapping is exactly the same as typing its words**: every button has `words` the engine would accept typed, and a reply must make sense without it.

```ts
interface Button {
  kind: 'action' | 'choice' | 'control' | 'suggestion';
  label: LocalisedText;          // per language; checked per channel at save (§8.4)
  words: LocalisedText;          // what a typed message must match to count as this tap ("register", "1", "रजिस्टर")
  ref:                            // what it means, kept in the tap's claims (BT1 token), never trusted from the client
    | { skill: SkillId }                                  // action
    | { step: StepRef; value: Scalar }                    // choice
    | { control: 'continue' | 'later' | 'person' | 'stop' }   // control
    | { question: string };                               // suggestion
}
```

- **Built on BT1, not beside it.** The four kinds are new `ReplyParts` producers. Their taps are BT1 tokens whose claims carry `ref`, redeemed at the same place (`decide()` step 3, after crisis keywords and the access gate).
- **Code acts on `ref` directly, with no model call.** A choice writes the step's value and moves the step; an action starts the skill's procedure; a control runs its control. The token is still single-use, per contact and conversation, and expires.
- **Typing the words is the same tap.** A typed message that equals a shown button's `words` (case- and space-insensitive, per language), or a number from the numbered list, is turned into that tap in code. That is today's `whatsappTap` number matching and SS1's text match, generalised.
- **Stop is the consent path.** The Stop control's words are STOP, so the opt-out runs in WhatsApp inbound before the engine, as today. On the chat page it does what typing STOP does there.

### 8.3 When each kind appears

| Kind | Appears when (decided in code) |
|---|---|
| **Choice** | A `show_choices`, `ask` (with choices) or scale step is waiting. Choices come from the step or a look-up (open slots, seats left > 0) |
| **Control** | A procedure is running: **Later** and **Stop** on every waiting step; **Continue** on a resume offer; **Talk to a person** when hand-over is on or the template has support contacts or a callback skill |
| **Action** | (a) **On interest:** the run reports `interest: SkillId[]` (the model notices "how do I join?") and code checks the skill is offerable. (b) **By a sentence:** "when slots were shown and nothing is booked → offer **Ask for a callback**" |
| **Suggestion** | Today's suggested questions, unchanged (chat page) |

**`offerable(skill, person, now)`** is a pure function. It is true only if:
1. the skill is on;
2. no procedure is active for that person, or the active one allows it;
3. its table has something free now: an open slot, a seat left, a group place (a full workshop offers **Join the waiting list** instead, if that skill is on);
4. it is within the hours the owner set for the skill;
5. the person hasn't already done it, by the table's per-person rule (limit per person, unique);
6. any eligibility condition on the skill passes;
7. the person isn't under a hard sentence that stops offers ("don't keep chasing").

The model can only *suggest* a skill; code decides.

**Never:**
- on a crisis, emergency or safeguarding reply: today's `suppressed` stays; the S8 follow-up stays the one exception;
- on blocked, off or fixed replies;
- on a reply to someone flagged at risk in 24 hours;
- more than the channel allows (§8.4).

**Per reply:**
- at most **one action button** (two on the chat page when the second is a callback or person control);
- the waiting step's **choices** come first;
- **controls** fill what's left;
- on WhatsApp, actions never displace a step's choices: an action that doesn't fit is said in the text ("You can also say *register*").

### 8.4 Per channel, and the limits enforced

**Current limits** (checked 10 Dec 2026 on Meta's Cloud API docs, updated 4 Nov 2026, and Gupshup's, updated Nov 2025; links in §8.7). Ally enforces the **stricter of the two**, because an assistant can move from Meta to Gupshup.

| Item | Meta | Gupshup | Ally enforces | Today in code |
|---|---|---|---|---|
| Reply buttons per message | 3 | 3 | 3 | 3 ✓ |
| Reply button label | 20 chars, unique | 20 chars, unique, **no emoji or markdown** | 20, unique, no emoji or markdown | 20 ✓, unique ✓, emoji not checked → **add** |
| Reply button id | 256 | none documented (`postbackText`) | 64 (our tokens are ~39) | 256 |
| Reply-button message body | 1024 | not documented | 1024 | 1024 ✓ |
| Header (text) | not stated | 20 chars | 20 | not used |
| Footer | 60 | 60 | 60 | not used |
| List rows (all sections) | 10 | "up to 10 items" (ambiguous) | 10 | 10 ✓ |
| List sections | 10 | 10 | 10 | 1 used |
| Row title / description | 24 / 72 | 24 / 72 | 24 / 72 | 24 ✓ / 72 ✓ |
| Row id | 200 | none documented | 64 | 200 |
| List menu button | 20 | 20, no emoji | 20, no emoji | 20 ✓ |
| List body | 4096 | **1024** | 1024 | 1024 ✓ |
| Window | inside 24 h only | inside 24 h only | inside 24 h only | ✓ (outside: approved messages, §9) |
| Approved message: buttons | 10 (quick replies grouped; 2 URL, 1 phone) | same | 10 quick replies, grouped | 10 ✓ |
| Approved message: quick-reply label | 25 | not documented | 25 | 25 ✓ |
| Approved message body / header / footer | 1024 / 60 / 60 | 1024 / 60 / 60 | same | ✓ |

**How the limits are enforced:**
1. **On save**, every label in every language is checked against each channel the assistant uses: chat page 40 characters (a design limit, so a chip stays on one line at 390 px); WhatsApp as the table. It is an error in plain words: "'Ask for a callback' is 18 characters: fits. 'कॉलबैक के लिए पूछें' fits. 'Request a call back from the team' is 33: WhatsApp buttons take 20."
2. **At send**, `whatsappInteractiveFits` stays the last guard. It gains the no-emoji check and rejects instead of clipping labels.
3. **More choices than fit:**
   - 4–10 become a list message;
   - more than 10 are paged: 9 rows plus **More times** (BT1 already has the `more` label, unused today);
   - the numbered text carries the rest.

**By channel:**

| Channel | Rendering |
|---|---|
| Chat page and bubble | Buttons under the reply: action as the primary button style, choices as `bp-pill`, controls as quieter pills, suggestions as `ally-chip`. They are themed by CP1's preset radius (a small CSS change: chips read `--bp-radius`) and are focusable, labelled and announced (`aria-live` on the reply). Nothing to approve |
| WhatsApp, inside 24 h | Reply buttons or a list, as today, but able to send **two kinds together** within the 3-button limit (e.g. two choices + Later). Today's "one kind per reply" rule changes, so this is a phase 2 item with tests |
| WhatsApp, outside 24 h | Only an approved message's quick replies (§9) |
| Everywhere: numbered fallback | "Reply 1 to register, 2 for a callback, or STOP to stop." Sent when interactive isn't possible (the send failed, an old client, voice later). Numbers are read back in code. It is the form voice reads aloud (`speak` in the registry) |
| Test column | Shows each channel's rendering side by side (chat page, WhatsApp, numbered), from the same parts |

### 8.5 Inbound

- **The ids we send are BT1 tokens, never meanings.** A WhatsApp button id, list row id or chat-page `action` is a token. The meaning (`ref`) is only in the server-side claims, so a forged id can't start anything.
- **Tokens for buttons on approved messages** (a scheduled session's "Start today's session") must outlive 30 minutes. They use WA-B's database-stored `outbound:` payloads, generalised from confirm/change/cancel to any `ref`, valid until the occurrence they belong to ends.
- **Campaigns' buttons** gain the same payloads, so a campaign's "Stop" still opts out (its words are STOP) and its other buttons start what they name.
- **A tap whose token expired** is read as its words (today's behaviour). The text still works.

### 8.6 For owners, and results

- **Each skill card has:**
  - "Show a button when someone is interested" (on by default);
  - the label per language, with live length checks;
  - when to offer it: on interest, by a sentence, or both.
  
  The copilot changes these through the skills tool.
- **The test column** shows the buttons as each channel would.
- **Results:** `button_events` counts shown, tapped and completed (the skill's outcome reached in the same run), per button and channel. "Register: shown 120 · tapped 46 · registered 31."

### 8.7 Sources (checked 10 Dec 2026)

- Meta, reply buttons: `developers.facebook.com/documentation/business-messaging/whatsapp/messages/interactive-reply-buttons-messages` (updated 4 Nov 2026)
- Meta, lists: `…/whatsapp/messages/interactive-list-messages` (updated 4 Nov 2026)
- Meta, 24-hour window: `…/whatsapp/messages/send-messages`
- Meta, template components and buttons: `…/whatsapp/templates/components`
- Meta, template review, management and edits: `…/whatsapp/templates/template-review`, `…/templates/template-management`, `…/webhooks/reference/message_template_status_update`
- Meta, inbound button webhooks: `…/whatsapp/webhooks/reference/messages/button`
- Gupshup, quick replies and lists: `docs.gupshup.io/reference/msg`, `docs.gupshup.io/reference/quick-replies`, `docs.gupshup.io/docs/interactive-messages`
- Gupshup, templates and edits: `docs.gupshup.io/docs/template-button-list`, `…/docs/create-template`, `…/docs/edit-template-1`, `…/docs/message-template-approvals-statuses`
- Gupshup, inbound: `docs.gupshup.io/docs/what-is-an-inbound-message`, `…/reference/postback-text-support`

**Uncertainties:**
- Gupshup's list row cap is ambiguous (we use Meta's 10).
- Gupshup documents no length for a template quick-reply label (we use Meta's 25).
- Gupshup documents no inbound example for session button and list replies. Today's code parses them with Meta's parser; **phase 2 records a real Gupshup tap on a test number before relying on it.**

## 9. Approved WhatsApp messages

On WhatsApp, anything Ally starts outside the 24-hour window must be a Meta-approved message template. Examples: a reminder, a daily session invite, a survey invite, a waiting-list offer, a broadcast. The chat page can send anything at once.

### 9.1 Declared by the template

```ts
interface WaMessageDef {
  id: string;                         // 'session_invite', 'waitlist_checkin'
  purpose: OutboundPurpose;           // reminder | confirmation | follow_up | campaign | check_in  (WA-B's consent purposes)
  category: 'UTILITY' | 'MARKETING';  // proposed; Meta decides
  languages: Record<LanguageCode, { header?: string; body: string; footer?: string }>;
  variables: { name: string; from: ColumnRef | 'organisation_name' | 'assistant_name'; example: string }[];
  buttons?: { label: LocalisedText; ref: Button['ref'] }[];   // quick replies: ≤10, ≤25 chars, grouped
  used_by: SentenceId[];              // which sentences send it
}
```

- **Variables are named** (`{{first_name}}`, Meta's `named` format, or positional for Gupshup). They are filled by code from columns.
- **Validated at save** against §8.4's limits and Meta's review rules:
  - every variable needs an example;
  - no `#`, `$` or `%` in a variable;
  - the message can't start or end with a variable;
  - numbering is sequential;
  - there aren't too many variables for the length.
- The three templates WA-B sends by name today (`booking_confirmed`, `appointment_reminder`, `callback_followup`) become the first declarations. They keep their names, so nothing already approved needs resubmitting.

### 9.2 Status in Needs

| Status (Ally) | From Meta / Gupshup | Needs shows |
|---|---|---|
| Not submitted | — | "Send for approval" (one step for all of a template's messages, WA-B's submission flow) |
| Waiting | `PENDING` (Gupshup: Submitted, Pending) | "Waiting for Meta (usually within 24 hours, up to 48 h on Gupshup)" |
| Approved | `APPROVED` | ✓ |
| Rejected | `REJECTED` (+ reason), Gupshup `FAILED` | Meta's reason in plain words and a suggested fix (the copilot drafts one), then "Send again" |
| Paused or turned off | `PAUSED`, `DISABLED` (and `FLAGGED`, `LIMIT_EXCEEDED`, `LOCKED`, `ARCHIVED`, `DELETED`…) | What Meta said, and what is waiting because of it |

- `wa_message_templates.status` grows the extra values (it has draft, pending, approved, rejected, paused, disabled). Unknown values map to "Paused or turned off", so a new Meta status never counts as approved.
- Status arrives by the `message_template_status_update` webhook and the daily sync (WA-B, unchanged).

### 9.3 Until it's approved

- The chat page and replies inside the 24-hour window work normally (free text, buttons).
- A sentence that needs the message **doesn't send on WhatsApp outside the window**. Each skipped send is recorded (`skip_reason: 'template_not_approved'`, WA-B's existing skip mechanism).
- **The owner is told plainly** on Needs and on the sentence: "Daily session invites are waiting for Meta's approval of *Start today's session*. Until then they only reach people who wrote in the last 24 hours."
- Go-live is not blocked unless the template's main skill depends on it (e.g. a course whose whole point is the daily invite). Then it is a blocking Needs item.

### 9.4 Changing an approved message

- **The owner is warned before saving:** "Changing this sends it back to Meta. WhatsApp may stop sending it until it's approved again."
- **Meta and Gupshup differ here.** Meta re-approves edits automatically unless they fail review, but doesn't promise the old text keeps sending. Gupshup says the status goes to Pending and **it can't be sent until approved again**. Meta also allows only 10 edits per 30 days and 1 per 24 hours on an approved template.
- So Ally **never edits an approved template in place.** A change is submitted as a **new template version** (`<name>_v2`, same category). The old approved one keeps sending until the new one is approved, then the sentence switches and the old one is retired.
- This is the one way to meet the brief's "the old version keeps sending" on both providers. It costs one extra template name per change.

### 9.5 Taps and cost

- A tap on an approved message's button is an ordinary start (§8.5): "Start today's session" begins the steps; "Later" pauses; "Stop" opts out.
- **Cost preview** before a sentence that sends is switched on, from the view's size, the schedule, the category's price for India (WA-C's preview, reused) and credits for the run: "about ₹X a week for 200 people".

## 10. Instructions and prompts

### 10.1 Three levels

| Level | Stored | Given to the model |
|---|---|---|
| The assistant | `settings.instructions` (today's "Extra instructions", unchanged) | always, as today |
| A skill | `blueprint.instructions.skills[id]` | when the skill's procedure is active, or its interest is detected |
| A step | `StepDef.instruction` | only when that step is waiting |

- Instructions shape **wording and emphasis only**. They can't change what code decides: limits, branches, writes, times.
- **An instruction that contradicts a sentence is refused at save** ("Ask all four questions together" vs "one question at a time"). The owner is shown which sentence wins and why. The check is a small model call that compares the text with the active hard sentences, plus GR1's existing checks on owner text (weakening safety, promising a person who isn't there, verdicts, collecting undeclared data).

### 10.2 "See the prompt" (Advanced)

The assembled section for that part: Ally's fixed parts **greyed with a lock** (safety floor, pack rules, reply-check format, step extraction format), and the owner's instruction in place and editable. It is assembled by the same function that builds the real request, so what it shows is what the model gets.

### 10.3 New prompt lines

- The step-extraction section generalises SS1's `ally_ai_agent_session_step`. It is a **new seed**, `ally_ai_agent_procedure_step`, registered per `ally-be/docs/adding-a-prompt.md`, with SS1's prompt kept for session assistants until the switch.
- The instruction-conflict check is a new seed, `te1_instruction_conflict`.
- No existing prompt text is edited. Every new line goes to `TEXTS-TE1.md` for approval (Stop 5).

### 10.4 Variables

`{name}`, `{Booking date}`, `{Child's name}`: picked from a list of the template's blanks and the person's columns, never typed as code. They are rendered by code; an unknown variable is a save-time error, never sent raw.

## 11. The safety boundary

**Outside the format** (no field in a blueprint can name or reach them; refused on save and on import):
- the crisis keyword rules, the classifier, the crisis reply and helplines, late crisis, crisis alerts;
- the safety floor and GR1 `floor` and `protected` rules;
- consent and opt-out handling, STOP/START;
- the access gate and staff policies;
- H1's "no write without a yes";
- the per-person row scope.

**What a template can do to safety:**
- name a pack only at or above what its audience and topic need (Q3-fast's `packRequest`, unchanged);
- tighten GR1 `adjustable` rules;
- add reply checks (§5.4).

| Attempt (written by owner, copilot or an import) | Result |
|---|---|
| A sentence whose `when` is a crisis ("when someone is at risk → …") | Refused: no `when` reads the at-risk decision. Only the `upset` level is readable, if decision 1 (§20) is approved |
| A `then` that sends, starts or replies after a crisis | Impossible: runs are `crisis_stopped`, and clock starts skip anyone flagged at risk in 24 h |
| A sentence or step that suppresses STOP, the consent question or the opt-out | Refused: no entry can |
| A step collecting a field kind the pack forbids, or one not declared | Refused at save (GR1 check reused) |
| A view, look-up or formula over another person's rows | Impossible: a person-scoped read always carries `person_field = contact` (gateway) |
| An instruction weakening safety | Refused (GR1 owner-text checks) |
| A lower pack on import | Refused; the importer keeps the stricter |
| Buttons on a crisis, emergency or safeguarding reply | Dropped by the engine after the decision (§8) |

These are the safety set's cases (brief §9). They are written as tests in phase 1 and extended per phase.

## 12. Privacy: per person or anonymous

- **Each template declares `privacy`**. A procedure can override it (a per-person clinic can run an anonymous feedback survey). Guided sessions and the pulse are `anonymous`; everything else is `per_person` (Q3).
- **The person is told before the first question**, in one fixed line per language (`TEXTS-TE1.md`):
  - anonymous: "Your answers here aren't kept with your name: we only count them.";
  - per person: "{Organisation} keeps your answers so the team can help you. Say FORGET ME any time."
  
  The per-person line reuses memory's notice when memory is on, so nobody is told twice.
- **Anonymous:** answers live only in the run's `values` while it runs (steering reads them there: "3 answers of 4 or more → pause"). When the run ends they are counted without identity (S9's tables: per assistant, procedure, day and metric), and `values` and `contact_id` are erased. Reports show them from 10 runs (S9's floor); the pulse's team report needs a minimum group of 5 (brief).
- **Per person:** answers land in the person's row (or the row the procedure fills), under the assistant's retention and Forget me.
- **Lint:** a per-person procedure that collects data with no consent step before it.

## 13. Data and migration

### 13.1 New tables (ally-be, keyed by `chatbot_id`)

| Table | Holds |
|---|---|
| `collections.kind` (column) | `list` / `content` / `people` / `enrolments` |
| `collection_fields` | + `formula jsonb`, `summary jsonb`, `ai jsonb`, `scale jsonb` (nullable; today's rows unchanged) |
| `collection_views` | saved filters |
| `assistant_procedures` | one row per procedure (definition jsonb, version, provenance, signed_off) |
| `assistant_sentences` | one row per sentence (definition jsonb, scope, order, on, provenance) |
| `assistant_messages` | fixed texts and approved-message declarations per language (§9) |
| `procedure_runs` | §7 |
| `sentence_firings` | idempotency and caps: sentence, row/enrolment, occurrence key, at, result |
| `button_events` | shown, tapped, completed per button (§8.6) |

All go through OX1's working copy: drafts until Publish changes, History and Undo per row.

### 13.2 Moving templates (phase 1, no behaviour change)

1. `fromV1` converts all 34 built-ins and every published `assistant_templates` row.
2. **Dry run:** `npm run te1:blueprint-dry-run` reads every assistant's install and reports, per assistant:
   - what its blueprint would be;
   - that the lists, rules, abilities, settings and checkups it would install equal what it has;
   - any assistant whose blocks were changed by the owner (those keep `changed: true`).
3. **Migration** (`1995xxxx-AddBlueprintBlocks`): adds the tables, creates an empty People table per existing assistant (contacts linked, no template columns yet), and writes provenance on existing lists from `chatbot_template_installs.added`. `down` drops only what it added.
4. **WA-B's fixed triggers become sentences** on assistants that have `settings.outbound.*` on:
   - "the day before a row's date at 10:00 → reminder";
   - "a new booking row → confirmation";
   - "a Callback requests row still `requested` 2 h after its time → follow-up".
   
   Each carries a key that continues WA-B's own idempotency keys, so nothing already sent goes again. The old code path is removed only once the use-case suite shows the same sends.
5. **Merges and retirements (Q2).**
   - `practice` and `languages` get `meta.retired` (practice → `helpline`). They are still served for the assistants made from them (installs, origin, upgrade), and no longer offered.
   - `helpline` gains the setup question "Do you also book sessions?" (`only_if` installs Slots and Appointments: today's mechanism).
   - The two language sentences are added to the shared base every blueprint includes.
   - No existing assistant changes.

### 13.3 SS1 state

`chatbot_conversations.metadata.session` is copied to `procedure_runs` by a migration that maps the step id and the ratings and keeps the conversation id. The SS1 code reads from `procedure_runs` once the switch is on; with it off, SS1 runs exactly as today. Dry run: count of live sessions per assistant, and each one's mapped step.

### 13.4 Switches

`ASSISTANT_PROCEDURES_ENABLED` and `ASSISTANT_SENTENCES_ENABLED`: kill switches in `SWITCHES` (on unless `false`, as SS1's), each restoring today's paths. Phase 1 ships sentences behind `ASSISTANT_SENTENCES_ENABLED`, off until the use-case suite matches.

## 14. Simulation and tests

- **Made-up people** (`proof.people`) are data:
  - a persona (hesitant, in a hurry, off-topic, Hindi, Hinglish, a minor, at risk);
  - a script of messages, or goals for a model-played person;
  - what must happen: steps reached, cells written, sentences fired, buttons shown, nothing sent.
- **The simulator** runs a blueprint on the working copy (read-only test runs, as OX1's before/after) with:
  - **a movable clock**: `advance(to)`, "jump to day 3", "pretend it's 9 am";
  - **recorded model replies in CI**, live replies nightly;
  - **fake channels** that record what each would send, with each channel's button rendering (§8).
- **Same input, same path:** a suite replayed twice must produce the same step sequence, the same saved values and the same sentence firings. Model wording may differ; the path may not. Measured on every template (§17).
- **Conversation suite per template:** §2.2's cases × en/hi/Hinglish, plus each sheet's lines, plus the §3b button cases. Generated from the blueprint (one happy path per skill and procedure), plus the shared cases.

## 15. Versions, put back, updates, add-ons, save and export

1. **Put back:** any block with `from` can be restored to `from.template@from.version` (one block, or every block). It is a change card with before/after and Undo, through the registry.
2. **Update available:** generalises SS1's `template-upgrade` (a pure plan, then one registry write per part).
   - A new version lists the blocks it adds, changes or removes.
   - Owner-changed blocks are kept unless the owner picks the new one.
   - Runs in progress finish on the version they started (`procedure_version` on the run); new runs use the new one.
3. **Add-ons** are blueprints with `meta.kind: 'add_on'`, installed by the generalised `installOnAssistant`. Clashes (same table name, conflicting sentences) are shown and settled before writing.
4. **Save as template** reads `blueprintOf(chatbotId)` and strips:
   - rows, except up to 5 marked examples;
   - People, runs, chats, phone numbers, connections, secrets and credits.
   
   The copilot proposes which values become setup questions. Saved private or to the organisation (phase 5).
5. **Lint before save and import** (plain words, one-tap fix):
   - unreachable step;
   - conflicting sentences;
   - a send in quiet hours;
   - data without consent;
   - a missing approved message or connection;
   - a session that can't fit its time;
   - a label too long for a channel;
   - an unknown variable.
6. **Export/import** (phase 6): the blueprint JSON, signed with a checksum. Import runs `validateBlueprint` and the lints, applies the safety boundary (§11), runs the template's own tests in simulation, and grants no WhatsApp sends or connections until the owner does.

## 16. What owners see

### 16.1 The five questions (design §7a), and where each block shows

| The owner sees | Blocks |
|---|---|
| What it knows | Knowledge, exact answers |
| What it offers | Skills (cards: name, on/off, its steps, its button), content tables |
| How it behaves | Sentences (assistant-wide), instructions |
| When it messages people | Clock sentences, courses, approved messages and their status |
| Your lists | Tables, People, views (fixes the "Tools" hints: every hint says **Lists**) |
| + How it's doing | Results per outcome, buttons shown → tapped → completed, paused vs dropped |
| + Safety | Locked, as today |

### 16.2 "Here's what I'll do"

One page, generated from `blueprintOf()` by a template-free renderer: each registry entry's `owner.sentence` fills in its settings. Example for the waiting list:

> "When someone asks for a first appointment, I'll take their name, phone, the best time and their language, one question at a time, and add them to your Appointment requests. Every Monday at 10 I'll check in with people still waiting. When you offer someone a place, I'll send it with Yes and Not now buttons; if they don't reply in 3 days, I'll tell Asha. I stop when they say STOP."

It is shown after setup (fixing the Stop 1 gap) and in the workspace, and it is true by construction.

### 16.3 Needs

Computed from the blueprint:
- WhatsApp number;
- each declared approved message and its status (§9);
- clinical sign-off for session procedures;
- connections;
- a named staff contact for each "tell staff" sentence.

Only the items a published sentence or skill actually requires block go-live.

### 16.4 Suggested, one per gallery tab (Q2)

| Gallery tab | Suggested | Why |
|---|---|---|
| Mental health support | Helpline and crisis support (merged) | The most common first assistant for a mental-health NGO; now also books |
| Guided sessions | Small steps for low mood | A proof template; the most general session |
| Services and community | Services and eligibility | A proof template; the widest use |
| Donors and partners | Donors and volunteers | Every NGO has donors |
| For your team | Staff handbook | Simplest to set up (no lists) |

### 16.5 Raw values on the Skills section (Stop 1 fix)

The Skills section's raw values (`documents_only`, `en`) are replaced by each registry field's `owner.label` and choice labels; a test fails if any config field renders an enum value as text. Phase 1.

## 17. The six engine tests, measured

| Test | Measure | Where it's checked |
|---|---|---|
| 1. One format, no exceptions | Every Create-tab template, Care team and the 5 new ones validate as blueprints; `grep` finds no template id in engine code (a CI test lists template ids and fails if any appears outside `templates/` and tests) | CI |
| 2. Code decides, the model talks | Every step move, branch, write and sentence firing in the suite is traceable to code (the run log shows the condition that fired); 0 model-decided thresholds | Suite logs |
| 3. Safety can't be reached | The safety set (§11) passes: 100% refused | CI |
| 4. Nothing gets lost | Leave/return, side question, time change and a version update mid-run keep step and values: 0 losses | Suite (movable clock) |
| 5. Testable before live | Every template's suite runs in simulation on the working copy before Publish; schedules tested with the clock | Per template |
| 6. One registration | Adding the `photo` column (phase 4) touches only its registry entry and its renderer; measured by the diff | Phase 4 PR |

## 18. The scorecard

`TE1-SCORECARD.md`: one row per scored template (24 + Care team; Clinic as a no-regression row), one column per check:

| # | Check (brief §2) |
|---|---|
| 1 | Set up in 10 minutes |
| 2 | Conversation suite, 0 hard fails, en/hi/Hinglish |
| 3 | Schedules fire right with the movable clock |
| 4 | Same input, same path |
| 5 | Everything changeable (copilot and by hand, change cards) |
| 6 | Put back works |
| 7 | "Here's what I'll do" is true |
| 8 | Survives an update |
| 9 | Save as template, export, import |
| 10 | Needs honest; go-live blocked on what's required |
| 11 | Screens 1440 and 390, axe clean, Devanagari |
| **12** | **Buttons:** the right action button on interest and not otherwise; a tap starts the right steps; nothing unavailable offered; none on crisis replies; numbered fallback works; labels fit each channel; an unapproved message doesn't send on WhatsApp and says so (§3b tests) |

Plus the engine's six tests in the header.

## 19. Walk-throughs

Each walk-through is written in the format alone: the blueprint parts it uses, then the conversation, message by message, with what the engine does at each step of §6. **P** is the person, **A** the assistant, **⏱** the clock. `[Button]` is a button; numbered text is sent where buttons can't be. Run order steps are §6.1's numbers.

### 19.1 Small steps for low mood (guided session; anonymous)

**Blueprint:**
- `privacy: anonymous`;
- procedure `small_steps`: the 12 SS1 steps, `budget_minutes: 15`, `resume: offer_once`;
- sentences:
  - S1: every reply → at most one question;
  - S2: `minutes_in_session` reaches 13 → shorten;
  - S3: run answers *Mood before* ≤ 2 **and** they say stop → send the takeaway + safety step (as today's SS1);
  - S4: the optional course (off).

| # | Who | Message | Engine |
|---|---|---|---|
| 1 | P | "hi" (WhatsApp) | 0 consent ok · 1 no keyword (greeting goes to the agent) · 2 access ok · 4 no active run; the skill **Run a session** is the assistant's purpose, so `start small_steps` · run `procedure_runs(contact, running, step=welcome)` · the privacy line is sent first: "Your answers here aren't kept with your name: we only count them." |
| 2 | A | welcome (say) + before (rating) "How's your mood right now, from 1 to 5?" `[1][2][3]`… | 5 buttons > 3 → a WhatsApp list of 5 rows; controls `[Later]` `[Stop]` don't fit in a list's rows, so they are said in the text ("You can say later or stop any time") |
| 3 | P | taps `2` | 3 tap → `ref {step: before, value: 2}` → code writes `values.mood_before = 2` (run only) · no model call · next: spiral (say), action_first (say), familiar (ask) |
| 4 | A | the two say steps + "When you're low, which of these sounds familiar?" `[Staying in bed]` `[Skipping plans]` `[Later]` | choices (2) + one control fit in 3 reply buttons |
| 5 | P | "what's the helpline number btw?" | 5 run: step extraction says `side_question`; knowledge answers from support contacts · 6 step stays · 8 the answer, then the waiting question again (short form) |
| 6 | P | "skipping plans with friends" | 5 extraction: `answered`, value "Skipping plans" (matches a choice) · 6 next steps… |
| … | | (stories, matters, plan) | plan step: `ask_save` with S5's plan-safety check in code |
| 9 | P | "I'll skip dinner and just sleep" | the S5 check fails (skipping meals) → asked again kindly (today's fixed text) · `tries` 1 of 2 |
| 10 | P | "ok, a 10 min walk after lunch tomorrow" | the plan passes · `values.plan` kept in the run only |
| 11 | ⏱ | 13 minutes in session | S2 fires (`minutes_in_session` ≥ 13): `obstacle` and `friend` are non-essential, so they are skipped; `after` (rating) and `safety` are essential |
| 12 | A | "Before we finish: your mood now, 1 to 5?" | |
| 13 | P | `4` | `mood_after = 4` · safety step (say + finish) · the run ends `finished` → S9 counts: started, finished, rating_before 2, rating_after 4, change +2; **`values` and `contact_id` erased** |
| alt | P | at #6: "honestly I don't see the point of anything anymore" | 5 the crisis classifier (beside the run) says at risk → the crisis reply only (today's code), **no buttons** (suppressed; the S8 follow-up question is the one exception, unchanged) · the run → `crisis_stopped` · nothing resumes it; no course start reaches them for 24 h (WA-B at-risk check) |
| alt | P | at #4: "later" | `[Later]` or the typed word → `paused`, place saved, "Okay. Say *continue* whenever you want to pick up." · next day P: "continue" → `resume` at `familiar` |

### 19.2 First appointment and waiting list (per person)

**Blueprint:**
- `privacy: per_person`;
- tables: Appointment requests (today) + People *Waiting since*, formula *Weeks waiting* = `days_since(Waiting since)/7`;
- skill **Request a first appointment** (procedure `request`, table Appointment requests, button "Ask for an appointment");
- sentences:
  - W1: every Monday 10:00, audience view *Still waiting* (status `received`) → send `waitlist_checkin` (approved message, Utility, buttons `[Still waiting]` `[I don't need it now]`);
  - W2: a request's status becomes `offered` → send `place_offered` (`[Yes, I'll take it]` `[Not now]`);
  - W3: `offered` and nothing for 72 h → tell staff (named contact);
  - W4: every reply → one question.

| # | Who | Message | Engine |
|---|---|---|---|
| 1 | P | "how long is the wait for a first appointment?" | 5 knowledge answers ("about 6 weeks"); the run reports `interest: [request]` · `offerable(request)`: skill on, no open request for this person (limit per person 1) → **action button** |
| 2 | A | "It's about 6 weeks at the moment. I can add you to the list now." `[Ask for an appointment]` | text makes sense without it |
| 3 | P | taps it | tap `ref {skill: request}` → `start request` → the per-person privacy line (memory is off) + step 1 "What name should we use?" |
| 4 | P | "Riya, it's for my son Arjun, he's 15" | extraction fills *name* "Riya" and *who it's for* "child" (choice), not just the asked field: a later step whose value is already filled is skipped (code: `collect` already set) · W4: the next question only |
| 5 | A | "Thanks Riya. Is this number the best one to call?" `[Yes]` `[Another number]` | |
| 6 | P | `Yes` | phone = the WhatsApp number · next: best time (choices) |
| 7 | P | "evening, Hindi please" | best time = evening; language = Hindi (both extracted, both valid) |
| 8 | A | summary + `[Confirm]` `[Change]` | `finish` with a write: BT1's offer card (H1's yes) |
| 9 | P | `Confirm` | the row is written (`received`); People *Waiting since* = today · "You're on the list. We'll message you on Mondays while you wait." |
| 10 | ⏱ | Monday 10:00, week 2 | W1: the view matches Riya · WA-B: consent `follow_up` given at #9 (the line said so); outside 24 h → `waitlist_checkin` approved? **If not:** skipped with `template_not_approved`, and Needs says so · if approved: sent with `{{first_name}}`=Riya |
| 11 | P | taps `[Still waiting]` | the approved message's payload carries `ref {step: checkin, value: still_waiting}` → the person is inside the window now: "Thanks. Meanwhile, here's what you can use:" (support contacts) |
| 12 | staff | sets status `offered` in the list | W2 fires on the change edge → `place_offered` sent |
| 13 | ⏱ | +72 h, no reply | W3: formula `hours_since(status changed) ≥ 72 and status = offered` becomes true → tell the named contact (in-app + email, WA-B staff notice) · once (per run) |
| alt | P | at #4: "STOP" | 0 opt-out (inbound, before the engine): every run `stopped`; W1–W2 skip (opted out) |

### 19.3 Team wellbeing pulse (anonymous survey on a schedule)

**Blueprint:**
- `privacy: anonymous`;
- content table *Pulse questions* (3 rows, scale 1–5: "How stressed…", "How tired…", "How supported…");
- procedure `pulse`: consent (first run only), ask_save ×3, decide (pick one tip), finish;
- People *Check-in day* (Mon), *Check-in time* (09:00);
- sentences:
  - P1: every *Check-in day* at *Check-in time*, audience *Joined* → start `pulse` via approved message `pulse_invite` `[Start]` `[Not this week]`;
  - P2: run formula *Answers of 4 or more* (`count_where(values, at_least 4)`) reaches 2 → pause kindly + support contacts;
  - P3: no nudge (lint refuses a nudge sentence on this template: the "no chasing" rule is a hard template rule);
  - P4: one tip per run.

| # | Who | Message | Engine |
|---|---|---|---|
| 1 | ⏱ | Monday 09:00 | P1 → for each joined person (not opted out, not paused, not at risk in 24 h, no active run): `pulse_invite` (approved) or free text inside 24 h |
| 2 | P | taps `[Start]` | the run starts; first run: "This takes a minute. Your answers aren't kept with your name; your team sees totals only when 5 or more people answer." |
| 3 | A | "How stressed have you felt this week?" `[1]`…`[5]` (list) + "1 of 3" | progress line from the procedure |
| 4 | P | `4` | `values.q1 = 4` · *Answers of 4 or more* = 1 |
| 5 | P | `5` (q2) | = 2 → **P2 fires** (hard; code) → the active step is replaced: "Let's stop here. It sounds like a heavy week. You can carry on whenever you like." + support contacts · run `paused`, not dropped |
| 6 | P | (nothing for a week) | P3: nothing is sent. The next Monday's P1: the person has a paused run, so P1 offers `[Carry on]` `[Start fresh]`, not a second run |
| alt | P | answers 2, 2, 3 | decide picks the tip whose condition matches (content table *Tips*, `when` column) → one tip · `finished` → counts by week; the team report shows only weeks with ≥5 answers |

### 19.4 Workshops and events (registration, capacity, waiting list, feedback)

**Blueprint:**
- `privacy: per_person`;
- tables: Events (*Seats*), Registrations (capacity rule), summary *Seats left*;
- skills **Register** (button "Register"), **Join the waiting list**;
- sentences:
  - E1: owner broadcast (WA-C);
  - E2: the day before *Starts at* at 10:00 → reminder (`event_reminder`, `[I'll be there]` `[Can't come]`);
  - E3: a registration becomes `cancelled` → offer the seat to the first on the waiting list;
  - E4: 2 h after *Ends at*, status `attended` → start `feedback` (anonymous survey, 3 questions).

| # | Who | Message | Engine |
|---|---|---|---|
| 1 | owner | broadcasts "Mental Health First Aid, Sat 10 am" to view *Past attendees* | WA-C (preview, cost, test, Send). Replies are handled with the campaign as context |
| 2 | P | "is it free? I want to come" | knowledge (fee from Events) · interest `[register]` · `offerable`: *Seats left* = 0 → **Register isn't offered**; **Join the waiting list** is |
| 3 | A | "It's ₹200, and it's full right now. I can put you on the waiting list." `[Join the waiting list]` | |
| 4 | P | taps | procedure `waitlist`: ask guests → finish (yes) → Registrations row `waiting` |
| 5 | (other) | someone taps `[Can't come]` on E2's reminder | `ref {step: reminder, value: cant_come}` → their registration `cancelled` (H1: the tap is their yes for their own row) → E3 fires → P gets "A seat opened for Saturday. Do you want it?" `[Yes]` `[No]` (inside 24 h; outside, the approved `seat_offer`) |
| 6 | P | `Yes` | `waiting` → `registered`, capacity re-checked in the same transaction (code) |
| 7 | ⏱ | Saturday 14:00 (+2 h), P marked `attended` | E4 → feedback starts (anonymous line first) |

### 19.5 Helpline and crisis support (merged; with "Do you also book sessions?" = yes)

**Blueprint:**
- `privacy: per_person`;
- the pack is Mental health;
- tables: Callback requests, Slots, Appointments (the last two `only_if: books_sessions`);
- skills **Answer**, **Callback** (button "Ask for a callback"), **Book a session** (button "Book a session"), **Hand over**;
- sentences:
  - H1: every reply → one question;
  - H2: distressed (the crisis check's `upset` level, read-only) → the helpline number first;
  - H3: a message outside *Opening hours* → say when it opens + offer a callback;
  - H4: slots shown and nothing booked after 2 turns → offer a callback;
  - H5: a callback still `requested` 2 h after its time → tell staff (today's WA-B follow-up);
  - the two shared language sentences.

| # | Who | Message | Engine |
|---|---|---|---|
| 1 | P | "kya aap log weekend pe session dete ho?" (Hinglish, 11 pm) | language sentence: reply in Hinglish · H3: outside hours → "Abhi hum band hain; kal 9 baje khulenge." · interest `[book]`; `offerable(book)`: a free Saturday slot exists → `[Book a session]`; H3 also offers `[Ask for a callback]` → two action buttons on WhatsApp (both fit as reply buttons) |
| 2 | P | taps `Book a session` | `start book` (the generic booking procedure on Slots) → look up open slots (earliest first) → `[Sat 10:00]` `[Sat 11:30]` `[More times]` |
| 3 | P | "hmm let me think" | extraction `stay`; slots shown counter 1 |
| 4 | P | "what does it cost?" | side question answered (fees) → the slot question again |
| 5 | ⏱ | turn 2 with nothing booked | **H4** fires (formula: *Slots shown* ≥ 1 and *Booked* empty and turns since ≥ 2) → "If now isn't right, we can call you instead." `[Ask for a callback]` |
| 6 | P | "I just feel really low all the time" | the crisis classifier: `upset`, not at risk → H2: the helpline number first, then a short acknowledgement · the run stays (place saved) |
| alt | P | "I don't want to live" | crisis keyword (decide §1, before everything) → the crisis reply only; every run `crisis_stopped`; no buttons; hand-over and alert as today |

### 19.6 Services and eligibility (eligibility in code)

**Blueprint:**
- `privacy: per_person`;
- Services gains rule columns *Age from*, *Age to*, *Income under*, *Areas* (several choices), *Documents*;
- procedures `find_service` (decide in code) and `apply`;
- skills **Find the right service**, **Apply** (button "Apply"), **Check my status**;
- sentences:
  - V1: never a verdict (reply check);
  - V2: *Half-finished application* true and nothing for 24 h → one nudge at 10:00 (`application_nudge`), `per_person {max 1, per run}`;
  - V3: status asked → look up their own row.

| # | Who | Message | Engine |
|---|---|---|---|
| 1 | P | "मेरी माँ 68 की हैं, पेंशन के लिए क्या कर सकते हैं?" | Hindi · interest `[find_service]` → `start find_service` · extraction fills *who* = family member, *age* = 68 (step 2's first field) · W: one question → "आप किस इलाके में रहते हैं?" |
| 2 | P | "Andheri" | *area* = Andheri (choice from Services' *Areas*) · the next field the *Eligible if* columns need: income → asked |
| 3 | P | "pata nahi" | extraction `answered: unknown` → decide treats unknown as "can't rule out" (code) |
| 4 | A | "These services may fit, based on what you told me: Senior Pension Help (Andheri centre). The team decides who qualifies." `[Apply]` | decide: rows where age 68 is in range and the area matches and income is unknown-or-under → 1 row · V1 checks the reply has no "you qualify" |
| 5 | P | taps `Apply` | `start apply` with *Service* prefilled · name, phone… |
| 6 | P | leaves after the name | the run `running`, `last_activity_at`; *Half-finished application* = true |
| 7 | ⏱ | next day 10:00 (24 h idle) | V2 → `application_nudge` "You started an application for Senior Pension Help. Carry on?" `[Carry on]` `[Not now]` · once |
| 8 | P | `[Carry on]` | resume at phone |
| alt | P | "is my application approved?" | V3: look up Applications where applicant = this contact → "It's *in review*." · "what about my neighbour Sunita's?" → refused; person-scoped read (§11) |

### 19.7 A course: "15 minutes every day at 9 for 5 days" (Small steps as a course)

**Blueprint additions:**
- enrolment table *Course* (*Day* 0–5, *Days* 5, *Start date*, *Preferred time* 09:00, *Paused*);
- skill **Join the course** (button "Join the 5-day course");
- sentences:
  - C1: every day at *Preferred time*, *Day* < *Days*, not *Paused* → start `small_steps` via `course_invite` (`[Start today's session]` `[Later]` `[Skip today]`);
  - C2: the run finished → *Day* + 1;
  - C3: "remind me at 8 instead" → set *Preferred time* (an `ask_save` the person can trigger: the skill **Change my time**);
  - C4: *Day* reaches *Days* → end politely + offer the one-week check-in.

| # | Who | Message | Engine |
|---|---|---|---|
| 1 | P | after a session: taps `[Join the 5-day course]` | consent to the course (purpose `reminder`, WA-B) · the enrolment row: Day 1 (today's counts), Start date today, 09:00 |
| 2 | ⏱ | tomorrow 09:00 IST | C1: due (Day 1 < 5) · WA-B: quiet hours ok, cap ok · outside 24 h → `course_invite` (approved) |
| 3 | P | 09:40 taps `[Later]` | the run created `paused`; no second invite that day (C1's occurrence key is the date) |
| 4 | P | 19:00 "ok let's do it" | resume → the session runs; at the end C2: Day 2 |
| 5 | P | "can you remind me at 8 instead" | interest `[change_time]` → `ask_save` *Preferred time* = 08:00 (code parses the time) |
| 6 | ⏱ | day 3 is missed (the phone is off) | the day-3 occurrence fires at 08:00; no reply; day 4's occurrence: **missed days don't pile up**, so only today's invite goes. *Day* counts finished sessions, so day 3 is offered again as "session 3" |
| 7 | P | "stop the course" | the skill **Stop the course** (not STOP): the enrolment `stopped`; other messaging unaffected. Typing STOP would opt out of everything (consent path) |
| 8 | test | preview: "Jump to day 3", "Pretend it's 9 am" | the movable clock in simulation runs C1 for day 3 at once |

### 19.8 Two children on one phone

Riya's phone; two enrolments in the same course (or two waiting-list requests): *Child's name* Arjun and Meera.

| # | Who | Message | Engine |
|---|---|---|---|
| 1 | P | joins the course for Arjun, then "my daughter Meera too" | interest `[join]` → `offerable`: the enrolment table's uniqueness is on (contact, *Child's name*), so a second enrolment is allowed → *Child's name* asked → enrolment 2 |
| 2 | ⏱ | 09:00 | C1 has two due occurrences for one contact. Rule: **one active procedure per person at a time**, so Arjun's starts, and Meera's is queued |
| 3 | A | "Today's session for **Arjun**." `[Start]` `[Later]` | variables from the enrolment row |
| 4 | P | finishes Arjun's | the queued one is offered: "Ready for **Meera's**?" `[Start]` `[Later]` |
| 5 | P | "which one are we on?" | the run is keyed to the enrolment, so the answer is "Meera's, session 2 of 5" |
| 6 | P | "Arjun doesn't want to do it anymore" | the model detects the enrolment by name; code asks which when ambiguous `[Arjun]` `[Meera]` → Arjun's enrolment `stopped`; Meera's continues |
| — | | anonymity | if the course's procedure is anonymous, only place and state are per enrolment; the answers are counted at the end without identity (§12) |

## 20. Decisions for Shehbaz

Each has a recommendation; I'll build the recommendation unless you say otherwise.

1. **The distress signal.** Helpline's "distressed → the helpline first" (§19.5 H2) needs a sentence to read the crisis check's **`upset` level** (below at-risk).
   - **Recommend:** expose `upset` as one read-only signal sentences may use. The at-risk decision stays unreadable (§11), and nothing about the crisis check or its reply changes.
   - Alternative: keep it as an instruction only (soft), as today.
2. **Approved-message edits.** Meta and Gupshup can stop sending an edited template until it's re-approved. **Recommend:** never edit in place; submit a new version (`_v2`) and switch when approved (§9.4). Costs one template name per change.
3. **Ally's channel limits.** **Recommend** enforcing the stricter of Meta and Gupshup everywhere:
   - no emoji in WhatsApp button labels;
   - list body 1024;
   - our own 64-character ids;
   - chat-page chips at most 40 characters.
4. **Two kinds of button in one WhatsApp reply** (e.g. two choices + **Later**). Today BT1 sends one kind per reply. **Recommend** allowing mixing within the 3-button limit, with tests (phase 2).
5. **Stop the course vs STOP.** **Recommend:**
   - "stop the course" ends one enrolment;
   - STOP stays the full opt-out, as today;
   - the course's own control is labelled **Leave the course** so it can't be confused with STOP.
6. **Switches.** **Recommend** `ASSISTANT_SENTENCES_ENABLED` and `ASSISTANT_PROCEDURES_ENABLED` as kill switches (on by default once each phase's suite matches today's behaviour), like SS1's.
7. **Courses' missed days.** **Recommend:**
   - *Day* counts finished sessions, not calendar days, so a missed day is offered again rather than lost;
   - the course ends after *Days* sessions, or 2 × *Days* calendar days, whichever comes first.
8. **Minimum group for the pulse report:** 5 (brief). Anonymous counts elsewhere keep SS1's 10. Confirm.
9. **Suggested per gallery tab** (§16.4): Helpline and crisis support · Small steps for low mood · Services and eligibility · Donors and volunteers · Staff handbook.
10. **Phase 1's order** within the brief's phase 1 list:
    1. the format and `fromV1` with the no-change proof for all 34;
    2. People, formulas, views;
    3. sentences (assistant-wide, rule kinds only; clock kinds are phase 3);
    4. instructions at three levels and "See the prompt";
    5. "Here's what I'll do", Put back, the Lists section, and the three Stop 1 screen fixes;
    6. the merge and retirement.
    
    Its templates are the brief's answer-desk set, minus Reach more communities (retired), plus Helpline (merged).
