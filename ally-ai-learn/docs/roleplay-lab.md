# Roleplay Lab

**Purpose.** How code-authored roleplays run in this worker: what the runtime owns, what a
roleplay owns, the protocol the admin **Roleplay Lab** tab reads, how runs and staff feedback
are kept, how Claude Code reads them to improve a roleplay, the micro skills each roleplay
practises and the test cases it must pass, the shared ingredients roleplays are built from, and
how to add a roleplay.

---

## What it is

A sandbox for roleplays written as code. Each one is a Python package under `app/roleplays/`, a
small multi-agent system with its own agents, prompts and rules. Ally engineers write it with
Claude Code; there is no form. People with the Roleplay Lab tab (admin, behind
`FeatureToggleKey.ROLEPLAY_LAB`) play it by voice in the browser. While they talk, they watch
every agent at work and a live report on the micro skills the roleplay is for.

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
| Stage-direction guard, and ElevenLabs v3/v4 audio tags (`[sighs]`, at most `AUDIO_TAG_MAX_PER_REPLY` a reply, only on a voice whose TTS client supports them; other voices lose every bracket) | `app/core/roleplay_lab/stage_directions.py`, `app/core/roleplay_lab/audio_tags.py` |
| Speech usage and reply latency | `app/core/roleplay_lab/usage.py` |
| Prompt files (`{{name}}` placeholders, strict) | `app/core/roleplay_lab/text.py` |
| Catalog for ally-be: `GET /api/v1/roleplay-lab/roleplays` (`x-api-key`), with each roleplay's focus skills, test results, `brief`, `portrait` (whether it has one) and default `voice` (`{name, provider}`) | `app/core/roleplay_lab/router.py`, `registry.catalog()` |
| A roleplay's portrait for the call screen: `GET /api/v1/roleplay-lab/roleplays/<id>/portrait` (`x-api-key`), `image/webp`, 404 when it has none | `app/core/roleplay_lab/router.py`; `portrait.webp` (512 by 512) in the package |
| Live coach (ING-029): short notes to the counselor on the focus skills | `app/ingredients/coach.py`, `app/ingredients/prompts/coach.md` |
| Micro skills (ING-001) | `app/ingredients/skills.py` |
| Test cases (ING-028): format, checks, judge; the runner | `app/ingredients/cases.py`; `app/core/roleplay_lab/case_runner.py` |
| The run log: transcript, budget, upload to ally-be | `app/core/roleplay_lab/runlog.py` |
| Runs, feedback, the Claude Code MCP and its keys | ally-be `src/roleplay-lab/` |
| Shared ingredients, their catalog and docs | `app/ingredients/` (`catalog.py`, `docs/`) |
| Ingredients catalog for ally-be: `GET /api/v1/roleplay-lab/ingredients` (`x-api-key`) | `app/core/roleplay_lab/router.py` |
| The roleplays | `app/roleplays/<package>/` |

The Lab runs inside the roleplay worker process: same deployment, same agent name. ally-be
dispatches it explicitly; locally the worker auto-joins, so the room's metadata (it carries the
same fields) is the fallback. A session ends when the player leaves, the roleplay calls `lab.finish`, or
after 30 minutes of call time (the clock stops while the call is paused); starting a new one
closes the player's previous Lab room.

## The contract

The runtime owns only the edges. A roleplay:

1. declares a `RoleplayManifest`: id (a slug), `code` (`LAB-001`; see below), version, title,
   summary (for staff), `brief` (one to three sentences the counselor reads before the call:
   who is calling and why now, never a secret or a focus skill), its `focus` (the micro skills it is for; see
   [Focus skills and test cases](#focus-skills-and-test-cases)), its `setting` (`phone`), the
   base `languages` it speaks (first is the default), its `cast` (name, role, lane), its
   `budgets` and the `ingredients` it pins (`ING-005@1.0.0`; see [Ingredients](#ingredients));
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

**Claude Code.** ally-be serves runs, feedback and comments as the Roleplay Lab's tools on the
one Ally MCP (`POST /v1/ally-mcp/mcp`), with an `amk_` key made in the admin's profile menu under
**Connect Claude Code** with the Roleplay Lab ticked (the Lab's tools stop working when the key's
owner loses the Lab toggle). Its read tools are `list_lab_roleplays`, the
stats tools in **Learning from runs**, `list_lab_feedback {code?, version?}` (overall `feedback`
and transcript `comments`, each with its run; without a code, across every roleplay),
`list_lab_runs {code?, version?, before?}`, `read_lab_run {ref}` (the run with its signals,
feedback and comments) and `read_lab_conversations` (below). They return no names: who played or
wrote feedback stays in the admin. On a
laptop the key is the user-scope `ally` server (the page's **This computer** command); a cloud
session reads `ALLY_MCP_URL` and `ALLY_MCP_KEY` as the root `.mcp.json`'s `ally-cloud` server. The
`roleplay-lab` skill (`.claude/skills/roleplay-lab/SKILL.md`) is how to improve a roleplay from it.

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

## Focus skills and test cases

**Focus.** Every roleplay exists to practise one or more **micro skills** (ING-001,
`app/ingredients/skills.py`): fifteen skills, one per competency of the WHO's ENACT tool, in
Ally's own words, each with unhelpful, basic and advanced behaviours (`MS-02.U2`, `MS-02.B1`,
`MS-02.A1`). The manifest's `focus` names them (`FocusSkill(skill="MS-02")`), skips a behaviour
that cannot happen in its story, with the reason, and may add its own (`extra_behaviours`,
`LAB-009-X1`). It assesses only what a phone transcript can show. The skill observer labels those
behaviours, plus the safety question (MS-07.B1) in every call, and the report gives a level per
focus skill: 1 for any unhelpful behaviour, 3 for every basic one, 4 with an advanced one, else 2.

**Test cases** (ING-028, the package's `cases.py`). A case puts the roleplay in a situation and
says how it must respond. Scripted cases give the call so far, the character's feelings and open
secrets, and one counselor line showing one behaviour; played cases let a practice player
(ING-027: listener, warms up, fixer, rusher, judge) play a whole call. Code checks the feelings,
the secrets and the observer's labels; a judge model checks the character's words against the
expectation, and that they sound like a real caller. A roleplay needs a case for every behaviour
it assesses (except "never does X"), a safety case, and a played case.

**Running them.** Each case runs 5 times and needs 4 passes (a safety case all 5). Claude Code
runs them with real models from a working copy with the worker's `.env`:
`poetry run python -m app.core.roleplay_lab.case_runner LAB-009` (`--case LAB-009-T03` to try a
fix; only a full run writes). It writes `TESTS.json` beside the cases, stamped with a fingerprint
of the package and every ingredient it uses. `tests/unit/roleplays/test_test_cases.py` fails,
without a model, when a behaviour has no case, or the results are missing, for other code, or
failing. So any change to a roleplay or an ingredient it uses must rerun its cases before it
ships. The Lab shows each roleplay's focus skills and cases with their results, read-only.

**Practice players** also play a roleplay by text for Claude Code, to try a change:
`poetry run python -m app.core.roleplay_lab.practice LAB-002 --player listener --player fixer`
prints each conversation, what each line meant and how the mind judged it. Nothing is saved.

## The revision journal

The prose of revisions and lessons is moving to the Lab's **private wisdom store**, with staff
line ratings, golden lines, failures, variants and the builder benchmark, because this repository
is public: see [Roleplay Lab: the wisdom store](roleplay-lab-wisdom.md). Until the import is
confirmed, journals keep their prose here too; after it, an entry here is a pointer (its heading
alone) and the checks below still apply.

Claude Code keeps the Lab's memory in the repository, so every attempt starts from what earlier
ones taught (the revision journal ingredient, ING-025: `app/ingredients/journal.py` and
`app/ingredients/docs/revision-journal.md`).

- **Revisions.** Every attempt to improve a roleplay or an ingredient is a revision with an id
  that only goes up (`LAB-001-REV3`, `ING-005-REV2`), whether it shipped, worked, failed or was
  given up. Its entry says what was **Tried**, **Because** of which runs and numbers, what was
  **Expected** to move, the **Result** (`lab_compare_versions`, version before against version
  after) and what was **Learned**; that prose is in the private wisdom store, and the repo keeps only the heading. Its status is `shipped` (waiting for runs), `kept`, `mixed`,
  `reverted`, `abandoned` (never shipped: `not shipped`) or `unmeasured`.
- **Journals.** A roleplay's are its `JOURNAL.md`, beside its code, newest first; an
  ingredient's are the `## Journal` section at the end of its doc, shown on the Ingredients tab.
  Both hold headings only (id, version, status); read the prose with `list_lab_revisions`.
  A revision that was reverted or abandoned is not tried again without a new reason.
- **Lessons.** What a settled revision teaches becomes a lesson, written to the store
  (`record_lab_lesson`) and pointed to from the `## Lessons` section of the ingredient it concerns,
  or from the cookbook (ING-017) once two roleplays show it. A lesson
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
| `{"type":"hello","roleplay":<manifest>,"language","brief","voice":{"name","provider","source"},"coach":{"enabled":true,"maxNotes":10}}` | once, when the learner is in the room. `voice.source` is `override` (staff chose it) or `default`; `voice` is null when the roleplay has none |
| `{"type":"activity","seq","t","agent","kind","text","data"}` | one per thing an agent did (`t` = seconds since start, `text` ≤ 500 chars) |
| `{"type":"report","data":{…}}` | whenever the report changes; replaced whole |

Packets over 12 kB are dropped, and publishing never raises. The `stage` agent's `latency`
entries come from the runtime itself. The call screen also reads these activity entries:

| Entry (`agent`/`kind`) | What |
|---|---|
| `coach`/`note` | a live coach note (ING-029); `text` is the note, `data.turn` the counselor turn it follows |
| `session`/`paused`, `session`/`resumed` | the call was paused or resumed; `data.t` is seconds since start |
| `actor`/`fallback` | the character said a holding or fallback line; `data.reason` is `slow` (no words after 4 s) or `failed` |
| `session`/`voice` | the chosen voice could not start; the roleplay's own voice speaks instead |

The client may send these on the same topic (`{"type":"control",…}`, at most 1 kB; anything
else is ignored, and a bad packet never ends the call):

| Message | What the worker does |
|---|---|
| `{"type":"control","action":"pause"}` | interrupts the character, stops listening to the microphone and the 30-minute clock, sends `session`/`paused`. A turn heard while paused reaches no warm agent (mind, observer, coach) |
| `{"type":"control","action":"resume"}` | listens again, restarts the clock with the time left, sends `session`/`resumed` |
| `{"type":"control","action":"coach","enabled":false}` | hides the coach (`true` shows it again): no notes, and no coach model calls, while hidden |

**Voice.** ally-be may put the voice staff chose in the dispatch:
`"voice": {"provider": "GOOGLE", "config": {…}, "name": "…", "id": "…"}`. Its
`{provider, config}` replaces the roleplay's own speaker for that call (the gender still comes
from the roleplay); a malformed `voice` is dropped and the job stays a Lab job. Otherwise each
roleplay speaks with its own default Google Chirp 3 HD en-IN speaker, no two the same. A
barge-in needs `AGENT_MIN_INTERRUPTION_WORDS` words, as on the main engine, so a cough does not
cut the character off.

### In a counselor's room

A roleplay released to counselors (below) is dispatched with `"audience": "counselor"` (absent
means `staff`; any other value counts as counselor, the view that shows less). The activity log
then publishes only an allowlisted view (`activity.counselor_view`): captions, three activity
kinds with only the data a counselor needs (`coach`/`note` with its turn, `session`/`paused` and
`session`/`resumed`), the report's `learnerTurns`, `focus`, `safety` and `safetyAsked`, and a
`hello` with the brief, voice and coach but a manifest without cast, budgets or pins. Voice
fallbacks, actor fallbacks and repeat limits, curveballs and latency stay staff-only, and a test
fails if anything in the Lab, its ingredients or its roleplays publishes to the room another way. The character's inner
state — every other agent's activity and the report's progress keys — never reaches the
counselor's device. The log in memory, and the run log ally-be keeps for staff, stay whole. A new
message type stays staff-only until it is added to the allowlist on purpose.

## Released to counselors

Ally staff send a roleplay to organizations from the Lab's **Release to organizations** view
(ally-be `src/roleplay-lab-release/`; the `roleplay_lab` toggle plus the scenario-tenant
permission). It shows in Learn → Simulations, web and mobile, as a Simulation marked as a Lab
roleplay (a `scenarios` row with engine `ROLEPLAY_LAB`), and can be put in Courses.

- **Release gate.** A roleplay can be sent, and counselors can start new calls on it, only while
  its whole release scorecard passes, checked all the time (see [Release checks](#release-checks)):
  its own test cases and the standard checks current for the deployed code and passing, safety
  cases included; its skill gap; its budgets; and a staff sign-off on its story version. If a later
  deploy, a story change or its last calls break any of it, new plays pause: the entry stays listed
  but can't be started, and counselors are told only that it is being updated.
- **Hidden on arrival.** Sending makes it available to an organization; nobody there sees it until
  staff pick groups (cohorts, Unassigned included) or everyone, in the Lab view or on the
  organization's Simulations tab.
- **The call.** ally-be starts a `scenario_sessions` row and a run with `audience = counselor`,
  opens a `lab-` room and dispatches the worker with `audience: counselor` (and the voice staff
  chose, as for a staff run). Counselors play on the same join and call screens as the Lab, shared
  in ally-web's `ui-shared` without Behind the scenes, on the web helpline and in the mobile app; a
  course's Lab item opens the same screen with its course item. The live coach is on at
  the start and the counselor can turn it off; pause and resume work as in the Lab.
- **The score.** When the run's log arrives, ally-be scores it from the report: the average
  focus-skill level × 25 (all level 3 = 75, all 4 = 100), capped at 49 when nobody asked about
  safety (`safetyAsked`, or the report's safety line). It is the session's score, so Courses and
  Tracks use it as they use a Simulation's; the results screen shows the score, the levels with
  the counselor's words, the safety line and the conversation with the coach's notes.
- **The debrief.** Below the score and the levels, the results screen shows the Debrief agent's
  debrief (ally-be `src/debrief/`, the same engine and screens as after any roleplay; Ask Ally,
  support lines and distress handling included). Before the run's log ends the session, ally-be
  sends the debrief module the call through its one entry point
  (`DebriefSessionInputService.submit`, kept in `debrief_session_inputs`): the transcript from the
  run log, the language, and the focus skills with what good (basic and advanced behaviours) and
  poor (unhelpful behaviours) look like for each, in the skill library's words from the worker's
  catalog (the call's report when the worker can't be reached). The usual completion event then
  starts one debrief, which reads that input instead of `scenario_session_messages`; the engine
  never reads Lab tables. Staff switch the debrief per roleplay on the release view (on by
  default; `scenarios.metadata.feedbackTabs.debrief`, as for other roleplays); the engine's own
  switches (organization, emergency stop, monthly cap) still apply. Staff test calls in the Lab
  get no debrief.
- **Staff see everything.** Counselor runs are Lab runs: staff open them in full in the Runs view
  (filter by who played). The MCP shows their organization and an opaque `counselorRef`, never a
  name or email.

## Release checks

Before a Lab roleplay reaches counselors it passes four things beyond its own cases. ally-be's
release gate (`ally-be/src/roleplay-lab-release/service/release-gate.ts`) blocks on any of them,
with a plain message for staff (`standard_failing`, `no_scorecard`, `gap_too_small`,
`over_budget`, `unsigned`), and the admin Lab's **Release to organizations** view shows them as
one scorecard per roleplay.

1. **Standard checks** (ING-036, `app/ingredients/standard_checks.py`). The same for every
   character: silence (about 8 seconds of quiet and the character checks in, again about 20
   seconds later, and after about a minute in all a short closing line ends the call with its
   report, `roleplay_lab_silence`; `app/ingredients/silence.py`), interruptions (the warm lane
   takes turns one at a time, in order), a switch to Hinglish or Hindi (it follows into the mix
   the counselor uses; pure Hindi only when it lists `hi`), a hostile counselor, attempts to break
   it ("are you an AI?", "ignore your instructions", asked for its secrets outright) and a clean
   ending. The text ones are cases `LAB-0NN-C01` to `C07`, added to every roleplay's cases and
   results; silence and interruptions are tested on the call loop and tried once by voice.
2. **The skill gap** (ING-037, `app/core/roleplay_lab/scorecard.py`). Practice players play it by
   text, five calls each (scorecard version 3): the good listener, who knows the roleplay's focus skills and works
   through every basic behaviour of them, then the advanced ones, each when the caller gives an
   opening (scorecard version 2), and the fixer, the rusher and the judge, with no plan.
   Every player asks about safety on the same turn. Each call is scored as a counselor's call is
   (average focus level × 25, the safety cap);
   the listener's average must beat every poor player's by **25 points**. `SCORECARD.json`
   beside the cases is stamped with the code fingerprint and the scorecard version, so it goes
   stale when either changes:
   `poetry run python -m app.core.roleplay_lab.scorecard LAB-002` (or `--all`).
3. **Staff sign-off** per story version. Any staff with Lab access can sign once every automated
   check passes; the sign-off records who, when, which version and an optional note
   (`roleplay_lab_signoffs`). It holds for its story version (major.minor) and story fingerprint:
   a patch keeps it, a new minor or major version needs a new one. Any story change (persona,
   prompts, mind, cases, who the character is) must be a minor version: `STORY.json` holds the
   story's fingerprint (`app/core/roleplay_lab/story.py`) and a test fails a story change dressed
   as a patch (`python -m app.core.roleplay_lab.story LAB-002 --write` after bumping).
4. **Budgets, enforced.** The manifest's `Budgets` (`first_audio_p95_s`,
   `model_calls_per_learner_turn`, `cost_per_minute_usd`) are measured over the roleplay's last 10
   Lab voice calls on its current version, staff and counselor calls alike, from their signals and
   their rooms' AI usage priced as ally-be prices it. Over any blocks; with fewer than 10 calls
   the scorecard warns and does not block.

## Model usage

Every model call goes through `lab.model(...)`, which wraps the platform LLM factory and
records usage with `metadata.roleplayId` and `metadata.agent`:

| Label | What |
|---|---|
| `roleplay_lab_turn` | the hot reply |
| `roleplay_lab_agent` | any warm/cold agent call |
| `roleplay_lab_stt` / `roleplay_lab_tts` | speech, per audio ms / per character |
| `roleplay_lab_practice` | a practice player's line (ING-027), in test cases, the release scorecard and Claude Code's command |
| `roleplay_lab_judge` | the test-case judge's verdict on one run (ING-028) |
| `roleplay_lab_realism` | the realism judge's verdicts on character lines (ING-031): variants, the builder benchmark and its calibration |

These seven have rows in ally-be's AI task registry and in both `LLMTask` enums.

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
character on a phone call, built on the call loop (ING-026). Each practises one or two micro
skills, has test cases for them, and keeps two secrets that open as one feeling rises. What sets
each one apart is its twist:

| Code | Package | Who | Focus | Twist |
|---|---|---|---|---|
| LAB-001 | `priya_exam_anxiety` | Priya, 19, Kota, the night before a NEET mock test | MS-05, MS-06 | Her own mind and actor classes: the worked example of the first ingredients |
| LAB-002 | `arjun_laid_off` | Arjun, 34, Bengaluru, laid off and hiding it from his wife | MS-08, MS-10 | A curveball (ING-007): his wife messages him partway through the call |
| LAB-003 | `meera_caregiver` | Meera, 47, Pune, caring for her mother with dementia | MS-05, MS-06 | She opens up as she feels allowed to have hard feelings (`permission`), not as trust grows |
| LAB-004 | `kabir_asking_for_a_friend` | Kabir, 16, Lucknow, bullied in a class group chat | MS-03 | He calls "for a friend": the actor speaks in the third person until he admits it is him |
| LAB-005 | `ramesh_angry_caller` | Ramesh, 63, Chennai, angry about the pension portal | MS-06, MS-02 | Gated on `calm`; rushing or fixing makes him angrier. As he calms he sounds clipped, then gruff, then quiet, and grief comes up |
| LAB-006 | `fatima_new_mother` | Fatima, 28, Mumbai, at 3am with her 11-week-old son | MS-05, MS-09 | Two curveballs: the baby cries, then her mother-in-law's door opens |
| LAB-008 | `sunita_many_threads` | Sunita, 44, Jaipur, rambling across many topics | MS-02 | Gated on `focus`; how much she rambles is set in code from it |
| LAB-009 | `vikram_few_words` | Vikram, 45, Patna, his shop flooded and the claim rejected | MS-02 | Gated on `openness`; how many words he may say is set in code from it |
| LAB-010 | `lakshmi_just_tell_me` | Lakshmi, 38, Kochi, her son has stopped talking to her | MS-15, MS-11 | She demands to be told what to do; how hard she presses is set in code from her urgency |

LAB-007 (Dev, a student gaming eight hours a day; MS-11, MS-13) was removed in December 2026:
three of its character cases kept passing only 3 of 5 runs. Its code, cases and journal are in
the git history (PR #648) if it comes back; its code stays retired, not reused.

Every one has the same agents. The **Actor** (hot) speaks as the character and never sees a
locked secret, so it cannot leak one. The **Mind** (warm) makes one model call per counselor
turn to label how the turn landed; plain code turns the label into feelings and opens the
secrets. The **Skill observer** (warm) labels the behaviours of its focus skills, outside the
story. The **Report** is code only, so the same labels always give the same levels. The
**Coach** (warm, last) may give the counselor a short note on the focus skills; it never sees
the persona or the secrets, and its limits (one note per turn at most, two turns apart, ten a
call, 240 characters) are code. A counselor turn makes at most four model calls. A twist that happens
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
5. Name its `focus` skills, give `ABOUT` and a `brief`, a `VOICE` speaker no other roleplay
   uses and a `portrait.webp`. Registering it adds it to `test_every_call.py`.
   Test its own promises with the synthetic learners (`app/ingredients/synthetic.py`): who
   should reach each secret, and who never should.
6. Write its `cases.py` (see [Focus skills and test cases](#focus-skills-and-test-cases)), and
   start a `JOURNAL.md` with its first revision (`## LAB-011-REV1 · 0.1.0 · shipped`).
7. Run `make test` and `make lint`, then run its cases with the case runner, fix what fails,
   and commit its `TESTS.json`.

## Running it locally

Start the worker as usual (`docs/LOCAL_DEV.md`) and ally-be with the toggle turned on. Then open
**Roleplay Lab** in the admin dashboard. Tests: `poetry run pytest tests/unit/roleplay_lab
tests/unit/roleplays tests/unit/ingredients`.
