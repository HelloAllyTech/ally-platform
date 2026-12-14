# Roleplay Lab

**Purpose.** How code-authored roleplays run in this worker: what the runtime owns, what a
roleplay owns, the protocol the admin **Roleplay Lab** tab reads, how runs and staff feedback
are kept, how Claude Code reads them to improve a roleplay, the shared ingredients roleplays are
built from, and how to add a roleplay.

---

## What it is

A sandbox for roleplays written as code. Each one is a Python package under `app/roleplays/`, a
small multi-agent system with its own agents, prompts and rules. Ally engineers write it with
Claude Code; there is no form. People with the Roleplay Lab tab (admin, behind
`FeatureToggleKey.ROLEPLAY_LAB`) play it by voice in the browser. While they talk, they watch
every agent at work and a live skills report.

No scenario, graph, events, scoring, SQS transcript or Skills Store prompt is involved. Each
session is a **run** in ally-be (`roleplay_lab_runs`): the worker sends its log (the
conversation as text, every activity entry, the report, how it ended) when it ends, and staff
leave feedback on it. See [Runs and feedback](#runs-and-feedback).

```
admin tab ──POST /v1/roleplay-lab/sessions──► ally-be ──records run LAB-001-R12, creates
    │                                                    lab-<id>-<rand> room, dispatches this
    │                                                    worker with {"kind":"roleplay_lab",
    │                                                    "roleplayId","runId",…}
    ▼
 LiveKit room ◄── app/worker.py dispatch_entrypoint ──► run_lab_session ──► roleplay.run(lab)
    │  audio both ways, captions on lk.transcription      │
    └─ data topic "roleplay-lab": hello, activity, report └─ on end: POST run log to ally-be
```

## Where things live

| Piece | Where |
|---|---|
| Routing a job to the Lab (the `lab-` room **and** `kind: roleplay_lab`) | `app/worker.py` `dispatch_entrypoint`, `app/core/roleplay_lab/dispatch.py` |
| Session lifecycle (join, wait for the learner, run, finish) | `app/core/roleplay_lab/session.py` |
| The contract: manifest, cast, budgets, `Roleplay.run` | `app/core/roleplay_lab/contract.py` |
| Which roleplays exist (one line each) | `app/core/roleplay_lab/registry.py` |
| Activity log protocol | `app/core/roleplay_lab/activity.py` |
| Model calls with usage per agent | `app/core/roleplay_lab/models.py` |
| STT/TTS/turn detection kit | `app/core/roleplay_lab/speech.py` |
| Speech usage and reply latency | `app/core/roleplay_lab/usage.py` |
| Prompt files (`{{name}}` placeholders, strict) | `app/core/roleplay_lab/text.py` |
| Catalog for ally-be: `GET /api/v1/roleplay-lab/roleplays` (`x-api-key`) | `app/core/roleplay_lab/router.py` |
| The run log: transcript, budget, upload to ally-be | `app/core/roleplay_lab/runlog.py` |
| Runs, feedback, the Claude Code MCP and its keys | ally-be `src/roleplay-lab/` |
| Shared ingredients, their catalog and docs | `app/ingredients/` (`catalog.py`, `docs/`) |
| Ingredients catalog for ally-be: `GET /api/v1/roleplay-lab/ingredients` (`x-api-key`) | `app/core/roleplay_lab/router.py` |
| The roleplays | `app/roleplays/<package>/` |

The Lab runs inside the roleplay worker process: same deployment, same agent name. ally-be
dispatches it explicitly; locally the worker auto-joins, so the room's metadata (it carries the
same fields) is the fallback. A session ends when the player leaves, the roleplay calls `lab.finish`, or
after 30 minutes; starting a new one closes the player's previous Lab room.

## The contract

The runtime owns only the edges. A roleplay:

1. declares a `RoleplayManifest`: id (a slug), `code` (`LAB-001`; see below), version, title, summary, the skills it
   `trains`, the base `languages` it speaks (first is the default), its `cast` (name, role,
   lane), its `budgets` and the `ingredients` it pins (`ING-005@1.0.0`; see
   [Ingredients](#ingredients));
2. implements `async run(lab)`: start a voice session with `lab.start_voice(agent, VoiceSpec)`
   and return. From there its own code decides everything;
3. reports what happens inside on `lab.log` and keeps a report current with `lab.log.report`.

`LabSession` (the `lab` argument) gives: `manifest`, `language`, `language_code`,
`room_name`, `log`, `spawn(coro, name)` (never raw `create_task`),
`model(agent, hot=…, temperature=…, model=…)`, `start_voice(...)`, and `finish(reason)`.

**Lanes.** `hot`: the learner waits on it (the reply). `warm`: runs after a learner turn,
beside the reply, never in front of it. `cold`: after or outside the session. Keep warm work
off the reply path. Latency is the product here as everywhere in this repo, and each
reply's latency is logged against the roleplay's own `first_audio_p95_s` budget.

## Runs and feedback

**Codes.** Every roleplay has a `code` in its manifest: `LAB-` and three digits, unique, never
reused and never changed (`registry.py` tests both). Staff see it on the Lab tab and use it with
Claude Code ("improve LAB-001"). A new roleplay takes the next free number.

**Runs.** ally-be records a run when a session starts and puts its id in the dispatch
(`runId`). Run numbers come from one sequence, so a run's reference, `LAB-001-R12`, is unique on
its own and names its roleplay. When the session ends (any way: the player leaves, the roleplay
finishes, the time limit, a failed start), the worker posts the run's log to
`POST /api/v1/roleplay-lab/runs/{runId}/log` with the service key and the room name:

| Field | What |
|---|---|
| `transcript` | the conversation as text: `{seq, t, speaker: player\|character, text, interrupted}` |
| `activity` | every `lab.log` entry, in order (without the wire `type`) |
| `report` | the last report |
| `endReason`, `durationS`, `startedAt`, `endedAt` | how and when it ended |
| `roleplayCode`, `roleplayVersion` | what actually ran |
| `signals` | the run's measurements (see **Learning from runs**); never trimmed |
| `trimmed` | counts of what was cut to fit, when anything was |

The log is capped (`MAX_LOG_BYTES`); over it, activity `data` goes first, then the oldest
activity, then the oldest transcript lines. Sending never raises, and a run without a `runId`
(an older ally-be, a local auto-join) sends nothing. **Text only: no audio is kept.**

**Feedback.** After a run, staff rate it (1–5) and say what worked and what should change. They can
also **comment on any words** in the run's saved conversation: select them, press Comment, write.
A comment keeps the line `seq` and character offsets where the selection starts and ends, and
ally-be copies the selected words (`quote`) from the stored transcript itself. Feedback and
comments are appended to the run, never edited. Right after a session the tab shows the overall
form, then the saved conversation to comment on once the worker's log arrives; the **Runs and
feedback** view shows every run with its conversation, comments, activity, report and feedback.

**Claude Code.** ally-be serves runs, feedback and comments as a read-only MCP at
`POST /v1/roleplay-lab/mcp`, with `rlk_` keys made in the Lab tab under **Connect Claude Code** (a
key stops working when its owner loses the Lab toggle). Its tools are `list_lab_roleplays`, the
stats tools in **Learning from runs**, `list_lab_feedback {code?, version?}` (overall `feedback`
and transcript `comments`, each with its run; without a code, across every roleplay),
`list_lab_runs {code?, version?, before?}`, `read_lab_run {ref}` (the run with its signals,
feedback and comments) and `read_lab_conversations` (below). They return no names: who played or
wrote feedback stays in the admin. This
repo's `.mcp.json` declares it as `roleplay-lab`, reading `ALLY_ROLEPLAY_LAB_URL` and
`ALLY_ROLEPLAY_LAB_KEY`; the `roleplay-lab` skill (`.claude/skills/roleplay-lab/SKILL.md`) is how
to improve a roleplay from it.

**Whole conversations.** Claude Code silently drops the end of a tool answer past its output
limit, so a long run could be read only in part. Every MCP answer is compact JSON, and one that
would be over `MCP_ANSWER_CHARS_MAX` (50,000 characters) is refused with a note on how to ask for
less. `read_lab_conversations {refs? | the find_lab_runs filters, withActivity?, limit?, cursor?}`
(`ally-be/src/roleplay-lab/service/roleplay-lab-conversation.service.ts`) returns whole
conversations, every line, each with the comments on it and the run's feedback; with
`withActivity`, each agent's notes follow the line they came after (`then`). It fills each page up
to that size (at most 25 conversations, 10 by default, up to 50 named refs). When there is more,
`next` is the cursor to continue from, and a conversation too long for one page comes in parts
(`part`, from line to line), so no line is ever left out. `complete: false` marks a run whose
worker log had to drop lines (`MAX_LOG_BYTES`). `read_lab_run` leaves out activity data, then
activity, then the conversation, in that order, rather than be cut, and says how to read what it
left out.

**Versions.** Bump the manifest `version` whenever you change a roleplay, so feedback stays tied
to the version it was about (`list_lab_feedback` can filter by version), and record the change in
its `JOURNAL.md` (see **The revision journal** below).

## Learning from runs

One run is an anecdote; many runs show what a roleplay does, and many roleplays show what an
ingredient does. So every run measures itself, ally-be sums the measurements, and Claude Code
reads the sums before it reads any single run.

**Signals.** `build_signals` (`app/core/roleplay_lab/runlog.py`) puts a small `signals` object in
every run log, version `SIGNALS_VERSION`. It holds counts and numbers only, never names or the
conversation's words, and it is counted as things happen, so trimming the log loses none of it:

| Key | What |
|---|---|
| `turns` | `player`, `character` and `interrupted` line counts |
| `replies` | reply times: `count`, `p50S`, `p95S`, `maxS`, the roleplay's `budgetS` and how many went `overBudget` |
| `progress` | from the inner-state ingredient (ING-005): `gateFeeling`, `level`, `stage`, `stageIndex`, `stagesTotal`, `secretsUnlocked`, `secretsTotal`, `landed` (turn labels counted) |
| `behaviours` | from the skill observer (ING-002): `counts` per behaviour, `turns` labelled, `missed` |
| `ingredients` | `{ING-005: {kind: n}}`: what each ingredient did, from `lab.log.emit(..., ingredient=CODE)` |
| `activity` | `{"agent.kind": n}` for every log entry (at most 60 kinds) |
| `pins` | the manifest's ingredient pins |

An ingredient adds its own signal with `lab.log.signal(name, value)`; only names in
`SIGNAL_NAMES` are kept, and a bad value is dropped with a warning, never raised. An ingredient
that wants its events counted tags them with its `CODE` (each module's `CODE` matches the
catalog; a test checks).

**Stats.** ally-be stores `signals` on the run (`roleplay_lab_runs.signals`) and sums them in code
over the newest 5,000 runs in the window asked for (`ally-be/src/roleplay-lab/service/roleplay-lab-stats.ts`).
The MCP's stats tools:

| Tool | What it gives |
|---|---|
| `lab_overview {since?}` | every roleplay with its run and version counts and its latest version's numbers; every ingredient the runs used, who pinned it at which version, and its events per run |
| `lab_roleplay_stats {code, since?}` | one row per version: runs, end reasons, duration, turns, reply times and over-budget share, how far players got (secrets, level, stage), behaviours per turn, ingredient events per run, ratings and comment counts |
| `lab_ingredient_stats {ingredient, since?}` | the same numbers for every roleplay that used it, one group per roleplay, roleplay version and pinned version, with the ingredient's own events per run |
| `lab_compare_versions {code \| ingredient, from, to, since?}` | two versions side by side, every number (`ended.*`, `durationS.median`, `progress.*`, `behaviours.*`, `ING-006.fallback`, `feedback.averageRating`…) before and after with its change; `enough` is false while either side is `tooFew`. For an ingredient, its two pins compared inside each roleplay that ran both |
| `find_lab_runs {code?, version?, ingredient?, secrets?, ended?, event?, slow?, maxRating?, hasFeedback?, since?, limit?}` | matching runs, newest first, each with a one-line digest, to choose which to read with `read_lab_conversations` |

A version with fewer than 10 runs is marked `tooFew`: its numbers are shown, but a claim that it
is better or worse than another needs more runs. Each answer says how many runs it read and
whether the window was full.

**The loop.** The `roleplay-lab` skill improves one roleplay: its journal and lessons first,
then the stats, the whole conversations behind an odd number and the feedback, then a change, a
version bump and a journal entry. The `improve-ingredients` skill
(`.claude/skills/improve-ingredients/SKILL.md`) works across roleplays: it compares an
ingredient's numbers across every roleplay that pins it, fixes a shared problem in the ingredient
rather than in one roleplay, and writes what it learned as a lesson.

## Practice players

A practice player (ING-027, `app/ingredients/practice.py`, doc
`app/ingredients/docs/practice-players.md`) is an AI counselor that plays a roleplay by text, so
a roleplay gets runs before, and between, people playing it. There are five, one per synthetic
learner (ING-013): **Listener**, **Warms up**, **Fixer**, **Rusher** and **Judge**. Each turn the
player is told how its line should land, following its learner's pattern (curious and open,
validating, advice…), and a model writes one or two spoken sentences. It knows only what was said
on the call, never the persona, feelings or secrets.

The whole roleplay runs for real (`app/core/roleplay_lab/practice.py`): a text Lab gives it the
same `lab` a voice call does, the actor answers while the warm lane runs, and the next line waits
for the warm lane, as on a call. A run ends after its turns (`practice_done`) or on an error or
its ten-minute limit (`practice_failed`), and its log is an ordinary run log with:

| Field | What |
|---|---|
| `player` | `{kind: "practice", key, name}` |
| `activity` | a `player/turn` entry per counselor line: what it was meant to do (`data.intended`) |
| `signals.practice` | `player`, `turns`, `intended` and `landed` counts per landing, `matched`, and `agreement`: the share of judged turns where the mind's label matched what the player meant |
| `signals.replies` | empty: there is no audio, so practice runs never move reply times |

**Who starts them.**

- **Staff**, from a roleplay card's **Practice players** button in the Lab tab: up to five
  players, one to three runs each. ally-be (`POST /v1/roleplay-lab/practice-runs`) records the
  runs in rooms named `practice-<roleplay>-<id>`, with a daily limit across the Lab, and asks the
  worker (`POST /api/v1/roleplay-lab/practice-runs`, service key). The worker queues them (two
  at a time, at most 30 waiting, else 503) and posts each log to the usual run-log route.
- **Claude Code**, locally, before shipping a change:
  `poetry run python -m app.core.roleplay_lab.practice LAB-002 --player listener --player fixer`
  plays the working copy and prints each conversation, what each line meant and how it landed,
  and the agreement (`--turns`, `--runs`, `--json`). It needs the worker's `.env` for the models
  and saves nothing.

**Kept apart.** ally-be stores the player on the run (`roleplay_lab_runs.practice_player`). The
MCP's stats and search tools count only people's runs unless asked (`players: "practice"` or
`"all"`), and the Runs view has People, Practice and All, with a badge on each practice run.
Practice runs show whether a roleplay's mechanics work in a conversation and where the mind
misjudges a turn; they say nothing about how real people play it.

## The revision journal

Claude Code keeps the Lab's memory in the repository, so every attempt starts from what earlier
ones taught (the revision journal ingredient, ING-025: `app/ingredients/journal.py` and
`app/ingredients/docs/revision-journal.md`).

- **Revisions.** Every attempt to improve a roleplay or an ingredient is a revision with an id
  that only goes up (`LAB-001-REV3`, `ING-005-REV2`), whether it shipped, worked, failed or was
  given up. Its entry says what was **Tried**, **Because** of which runs and numbers, what was
  **Expected** to move, the **Result** (`lab_compare_versions`, version before against version
  after) and what was **Learned**. Its status is `shipped` (waiting for runs), `kept`, `mixed`,
  `reverted`, `abandoned` (never shipped: `not shipped`) or `unmeasured`.
- **Journals.** A roleplay's are its `JOURNAL.md`, beside its code, newest first; an
  ingredient's are the `## Journal` section at the end of its doc, shown on the Ingredients tab.
  A revision that was reverted or abandoned is not tried again without a new reason.
- **Lessons.** What a settled revision teaches becomes a lesson: in the `## Lessons` section of
  the ingredient it concerns, or in the cookbook (ING-017) once two roleplays show it. A lesson
  says what to **Do**, **Because**, **From** (the revisions and runs it came from) and **Seen
  in**; the cookbook's also name their **Ingredients**.

The tests (`tests/unit/ingredients/test_journal.py`) check every journal and lesson: the format,
newest first, the newest shipped entry is the current version, and every revision a lesson cites
exists. `python -m app.ingredients.journal` (with the worker's `.env`) lists the revisions waiting
to be settled and the next free id of each roleplay and ingredient.

## Activity log protocol (data topic `roleplay-lab`)

The tab knows nothing about any roleplay's design; it renders these three message types:

| Message | When |
|---|---|
| `{"type":"hello","roleplay":<manifest>,"language"}` | once, when the learner is in the room |
| `{"type":"activity","seq","t","agent","kind","text","data"}` | one per thing an agent did (`t` = seconds since start, `text` ≤ 500 chars) |
| `{"type":"report","data":{…}}` | whenever the report changes; replaced whole |

Packets over 12 kB are dropped, and publishing never raises. The `stage` agent's `latency`
entries come from the runtime itself.

## Model usage

Every model call goes through `lab.model(...)`, which wraps the platform LLM factory and
records usage with `metadata.roleplayId` and `metadata.agent`:

| Label | What |
|---|---|
| `roleplay_lab_turn` | the hot reply |
| `roleplay_lab_agent` | any warm/cold agent call |
| `roleplay_lab_stt` / `roleplay_lab_tts` | speech, per audio ms / per character |
| `roleplay_lab_practice` | a practice player's line (ING-027) |

These five have rows in ally-be's AI task registry and in both `LLMTask` enums.

## Prompts live in the roleplay package

A Lab roleplay keeps its prompts as files inside its own package, not in the Skills Store. A
roleplay is code that is versioned and reviewed as one unit, and its prompts are part of it.
Each roleplay's tests check that every prompt takes exactly the values its code passes.

## Ingredients

Roleplays are recipes; the shared pieces they are built from are **ingredients**, in
`app/ingredients/`. Each has a code (`ING-001`, never reused), a status, a version and a doc,
listed in `catalog.py`. Staff read them in the admin Lab's **Ingredients** tab (ally-be relays
`GET /api/v1/roleplay-lab/ingredients`), and each roleplay card links to the ones it is built from.

| Status | Means |
|---|---|
| `ready` | Built, tested and used. A recipe-scope ingredient is ready only when some roleplay pins it (a test checks) |
| `draft` | Built and tested, waiting for its first roleplay or for a review (`review` says whose) |
| `planned` | Named and described, nothing built: no version, no source |

**Scope.** `recipe` ingredients are chosen by a roleplay and pinned in its manifest's
`ingredients` (`ING-005@1.0.0`). `lab` ingredients are the runtime and tools every roleplay gets:
the contract, voice kit, metered model calls, activity log, runs and feedback, the skills.

**Pins.** A pin names the version the roleplay was built and tested against. It is stale (shown
on the ingredient's page) when the ingredient's major version has moved on, or its minor below
1.0, or the pin is newer than the ingredient. Bump an ingredient's version when you change it:
patch for a fix, minor for something added, major when a roleplay using it must change.

**Rules.** Extract an ingredient once two or three roleplays need the same thing, not before; a
shared fix goes in the ingredient, not in one roleplay. An ingredient that touches risk, clinical
wording or a language carries a `review`, and its code refuses unreviewed content (the risk
ladder's rungs, the language packs). A new ingredient takes the next free code and gets its own
doc in `app/ingredients/docs/` and tests in `tests/unit/ingredients/`.

## The roleplays

Ten roleplays, all in English and all at the lowest risk rung ("not at risk"). Each is one
character on a phone call, built on the call loop (ING-026). Each trains two to five skills from
the shared vocabulary and keeps two secrets that open as one feeling rises. What sets each one
apart is its twist:

| Code | Package | Who | Twist |
|---|---|---|---|
| LAB-001 | `priya_exam_anxiety` | Priya, 19, Kota, the night before a NEET mock test | Her own mind and actor classes: the worked example of the first ingredients |
| LAB-002 | `arjun_laid_off` | Arjun, 34, Bengaluru, laid off and hiding it from his wife | A curveball (ING-007): his wife messages him partway through the call |
| LAB-003 | `meera_caregiver` | Meera, 47, Pune, caring for her mother with dementia | She opens up as she feels allowed to have hard feelings (`permission`), not as trust grows |
| LAB-004 | `kabir_asking_for_a_friend` | Kabir, 16, Lucknow, bullied in a class group chat | He calls "for a friend": the actor speaks in the third person until he admits it is him |
| LAB-005 | `ramesh_angry_caller` | Ramesh, 63, Chennai, angry about the pension portal | Gated on `calm`; rushing or fixing makes him angrier. As he calms he sounds clipped, then gruff, then quiet, and grief comes up |
| LAB-006 | `fatima_new_mother` | Fatima, 28, Mumbai, at 3am with her 11-week-old son | Two curveballs: the baby cries, then her mother-in-law's door opens |
| LAB-007 | `dev_gaming` | Dev, 21, Delhi, gaming eight hours a day | An extra feeling, readiness to change, shown in the report: it rises only when he is not pushed |
| LAB-008 | `sunita_many_threads` | Sunita, 44, Jaipur, rambling across many topics | Gated on `focus`; how much she rambles is set in code from it |
| LAB-009 | `vikram_few_words` | Vikram, 45, Patna, his shop flooded and the claim rejected | Gated on `openness`; how many words he may say is set in code from it |
| LAB-010 | `lakshmi_just_tell_me` | Lakshmi, 38, Kochi, her son has stopped talking to her | She demands to be told what to do; how hard she presses is set in code from her urgency |

Every one has the same agents. The **Actor** (hot) speaks as the character and never sees a
locked secret, so it cannot leak one. The **Mind** (warm) makes one model call per counselor
turn to label how the turn landed; plain code turns the label into feelings and opens the
secrets. The **Skill observer** (warm) labels the counselor's skills, outside the story. The
**Report** is code only, so the same labels always give the same report. A twist that happens
between turns, such as a curveball, is plain code in the warm lane (`after_turn`).

What every call promises is tested once, for every registered roleplay, in
`tests/unit/roleplays/test_every_call.py`: the prompts take exactly the values the code passes,
the actor never hears a locked secret, a listener reaches every secret within 14 turns, and a
judge or a rusher never opens one. Each roleplay's own test file covers its numbers and its
twist.

## Adding a roleplay

The `create-roleplay` skill (`.claude/skills/create-roleplay/SKILL.md`) walks Claude Code
through it. In short:

1. Start from the ingredients: read `app/ingredients/catalog.py` and pick the ready ones that
   fit. `app/roleplays/arjun_laid_off/` shows them put together on the call loop: a package with
   `roleplay.py` (a `CallRoleplay` subclass), `mind.py`, `persona.md`, `prompts/`, a journal and
   tests in `tests/unit/roleplays/`. Write your own code only for what makes this roleplay
   different.
2. Pin each ingredient you use in the manifest's `ingredients`, at its current version, and read
   the cookbook (`app/ingredients/docs/cookbook.md`) and each ingredient's Lessons for what
   earlier roleplays taught.
3. Give it the next free `code` (`LAB-011`, …) and add one line to `ROLEPLAYS` in
   `registry.py`. That line publishes it to the Lab tab.
4. Use `lab.model(...)` for every model call, so usage is labelled. A new **kind** of call (not
   just a new agent) needs a new label and its AI task registry row.
5. Registering it adds it to `test_every_call.py`. Test its own promises with the synthetic
   learners (`app/ingredients/synthetic.py`): who should reach each secret, and who never should.
6. Pass `lab.log` to the ingredients that take it, so their events and signals are counted, and
   start a `JOURNAL.md` with its first revision (`## LAB-011-REV1 · 0.1.0 · shipped`).
7. Run `make test` and `make lint`, then play it by text with practice players (**Practice
   players** above): a listener should open its secrets, a fixer should not.

## Running it locally

Start the worker as usual (`docs/LOCAL_DEV.md`) and ally-be with the toggle turned on. Then open
**Roleplay Lab** in the admin dashboard. Tests: `poetry run pytest tests/unit/roleplay_lab
tests/unit/roleplays tests/unit/ingredients`.
