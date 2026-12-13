# Roleplay Lab

**Purpose.** How code-authored roleplays run in this worker: what the runtime owns, what a
roleplay owns, the protocol the admin **Roleplay Lab** tab reads, and how to add a roleplay.

---

## What it is

A sandbox for roleplays written as code. Each one is a Python package under `app/roleplays/`, a
small multi-agent system with its own agents, prompts and rules. Ally engineers write it with
Claude Code; there is no form. People with the Roleplay Lab tab (admin, behind
`FeatureToggleKey.ROLEPLAY_LAB`) play it by voice in the browser. While they talk, they watch
every agent at work and a live skills report.

No scenario, graph, events, scoring, SQS transcript or Skills Store prompt is involved. A Lab
session leaves no record in ally-be except usage rows.

```
admin tab ──POST /v1/roleplay-lab/sessions──► ally-be ──creates lab-<id>-<rand> room,
    │                                                    dispatches this worker with
    │                                                    {"kind":"roleplay_lab","roleplayId",…}
    ▼
 LiveKit room ◄── app/worker.py dispatch_entrypoint ──► run_lab_session ──► roleplay.run(lab)
    │  audio both ways, captions on lk.transcription
    └─ data topic "roleplay-lab": hello, activity entries, report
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
| The roleplays | `app/roleplays/<package>/` |

The Lab runs inside the roleplay worker process: same deployment, same agent name. ally-be
dispatches it explicitly; locally the worker auto-joins, so the room's metadata (it carries the
same fields) is the fallback. A session ends when the player leaves, the roleplay calls `lab.finish`, or
after 30 minutes; starting a new one closes the player's previous Lab room.

## The contract

The runtime owns only the edges. A roleplay:

1. declares a `RoleplayManifest`: id (a slug), version, title, summary, the skills it
   `trains`, the base `languages` it speaks (first is the default), its `cast` (name, role,
   lane) and its `budgets`;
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

These four have rows in ally-be's AI task registry and in both `LLMTask` enums.

## Prompts live in the roleplay package

A Lab roleplay keeps its prompts as files inside its own package, not in the Skills Store. A
roleplay is code that is versioned and reviewed as one unit, and its prompts are part of it.
Each roleplay's tests check that every prompt takes exactly the values its code passes.

## The first roleplay: `priya-exam-anxiety`

Priya, 19, calls a student helpline from Kota the night before a NEET mock test. Four agents:

- **Actor** (hot): speaks as Priya, from the persona, her current feelings and what she is
  ready to share. It never sees a locked secret, so it cannot leak one.
- **Mind** (warm): one model call per counselor turn labels how the turn landed (six labels).
  Plain code (`MindState.apply`) turns that into trust, anxiety and shame, and unlocks two
  secrets at trust 0.45 and 0.70. Once unlocked, a secret stays unlocked.
- **Skill observer** (warm): labels the counselor's skills; outside the story.
- **Report** (code only): counts and rules, never a model, so the same labels always give the
  same report.

## Adding a roleplay

1. Copy the shape of `app/roleplays/priya_exam_anxiety/`: a package with `roleplay.py` (the
   `Roleplay` subclass), its agents, `prompts/` and tests in `tests/unit/roleplays/`.
2. Add one line to `ROLEPLAYS` in `registry.py`. That line publishes it to the Lab tab.
3. Use `lab.model(...)` for every model call, so usage is labelled. A new **kind** of call (not
   just a new agent) needs a new label and its AI task registry row.
4. Run `make test` and `make lint`.

## Running it locally

Start the worker as usual (`docs/LOCAL_DEV.md`) and ally-be with the toggle turned on. Then open
**Roleplay Lab** in the admin dashboard. Tests: `poetry run pytest tests/unit/roleplay_lab
tests/unit/roleplays`.
