# Roleplay Lab tools

**Purpose.** The commands Claude Code (or an engineer) uses to build and tune a Lab roleplay
(`app/roleplays/`, codes like `LAB-001`): try one counselor line, pre-check the test cases in
seconds, chat with a character and watch its inner state, run the cases in CI, check long calls,
and make a new roleplay's portrait. How the Lab works is in [Roleplay Lab](roleplay-lab.md); the
method that uses these tools is the [`tune-roleplay` skill](../.claude/skills/tune-roleplay/SKILL.md)
(ING-030 in the ingredients catalog).

---

## Before you run one

Every tool makes real model calls from your working copy and sends nothing to ally-be. Outside
the worker's container the settings need placeholders; with the cloud proxy the key is injected:

```bash
export OPENAI_API_KEY=proxy-injected   # or your own key
export SLACK_ALERTS_API_TOKEN=test SLACK_ALERTS_CHANNEL_ID=test LIVEKIT_LOG_LEVEL=INFO \
  LIVEKIT_API_KEY=test LIVEKIT_API_SECRET=test LIVEKIT_URL=wss://test.livekit.cloud \
  DEEPGRAM_API_KEY=test AWS_ACCESS_KEY_ID=test AWS_SECRET_ACCESS_KEY=test \
  SQS_MESSAGE_EVENT_QUEUE_NAME=test ELEVEN_API_KEY=test SARVAM_API_KEY=test HUME_API_KEY=test \
  CARTESIA_API_KEY=test SMALLEST_API_KEY=test LLM_TEMPERATURE=0.7 \
  CORE_SERVICE_BASE_URL=https://test.core-service.local CORE_SERVICE_API_KEY=test \
  SYNC_PROMPTS_TO_LOCAL=True LLM_USAGE_ENABLED=False
```

An "SQS queue URL" error on stderr at start is the usage queue failing to resolve `test`; it is
harmless. Unset these before the full unit suite (`LLM_USAGE_ENABLED=False` fails three
`test_llm_usage.py` tests).

**Every tool prints which model serves each agent first**, and warns if one is not served by
OpenAI (no key: the worker falls back to a local model). The tools build the roleplay's own
agents through `TextLab`, the same path as a call, a practice run or a case run, so each runs on
the model and temperature the roleplay gives it. A tool never names a model for a roleplay's
agent: a throwaway probe that did gave a misleading 0/20. The shared model meter
(`app/core/roleplay_lab/devtools/common.py`) only counts calls and cost, and every tool ends with
`Cost: about $…`.

## The tools

| Tool | Command | What it gives | Typical cost, time (LAB-001) |
|---|---|---|---|
| Probe one move | `python -m app.core.roleplay_lab.devtools.probe LAB-001 --case LAB-001-T05 --line "…"` | The mind's reading over `--n` runs (default 20: landing, each feeling before → after, secrets opened, a sample thought), the observer's labels as a tally (`MS-05.B2 20/20`), 3 replies, and with `--case` whether each expectation reaches 19 of 20 | $0.03, 15 s |
| Pre-check the cases | `python -m app.core.roleplay_lab.devtools.precheck LAB-001` | Every scripted case's move labelled 20 times by the roleplay's own observer (19 needed; an unwanted label more than once fails), and a lint of each case's wording. Exit 1 on any failure | $0.26, 30 s |
| Chat | `python -m app.core.roleplay_lab.devtools.chat LAB-001` | You type as the counselor; after each reply, every activity entry of that turn as `[agent.kind ING-…] text {data}`, whatever agent wrote it, the live coach's notes (`coach.note`, ING-029) included: a practice run keeps the coach quiet, chat lets it speak (`--no-coach` or `/coach off` to quiet it). `/state`, `/save <path>`, `/help`, `/quit`; `--script FILE` plays lines from a file | under $0.01 a turn |
| Long calls | `python -m app.core.roleplay_lab.devtools.longcall LAB-001 --turns 16 --runs 3 [--player fixer] --out longcall.json` | A table by turn band (1-4, 5-8, 9-12, 13+) of role slips, repetition and early insight over practice runs, the findings under it, and the JSON | $0.10, 40 s |
| Check a built roleplay | `python -m app.core.roleplay_lab.devtools.builder verify LAB-011 --package rohit_after_the_accident [--base START.json] [--out DIR]` | What a build changed against the record of where it started (`--base`; a Build tab build finds its own in `ROLEPLAY_LAB_BUILD_BASE`; no git: only its package, its own test file and one registry entry), its cases, coverage and results on the current code, no stage direction (`*sighs*`, `(laughs)`, `[pause]`) in a character line of its results, the story stamp, the release scorecard, its portrait, then the Lab's unit tests and `make lint`. Exit 1 unless every check passes; `--out` writes `report.md` and `report.json`. `build BRIEF.md --code LAB-0NN --package NAME --out DIR` first runs OpenCode on the brief (`--model`, default `openai/gpt-5.5`; no git, no web; it records where it started first), then this check, never trusting the agent's own report | no model calls, about 30 s; a build about an hour and $10–15 of agent tokens |
| Cases in CI | Actions → **Roleplay Lab cases**, or the PR label `run-roleplay-cases` | The case runner with the repo's key; results as artifacts and a job summary table | as a full case run |
| Portrait | `python scripts/make_portrait.py <package> "<one line describing the person>"` | `app/roleplays/<package>/portrait.webp`, 512x512, from `gpt-image-2` at 1024x1024 quality medium in the house style. `--out FILE` tries a description elsewhere; `--print-prompt` shows the prompt | one image |

The probe starts from a scripted case's history, feelings and open secrets (`--case`), or from a
file (`--history`: JSON `[["counselor", "…"], ["character", "…"]]` or
`{"history": […], "state": {"trust": 0.4}, "unlocked": ["key"]}`, or `Counselor: …` lines).
`--state trust=0.4` and `--unlocked key` add to either. Each run is a freshly built roleplay
brought to that moment exactly as `case_runner.run_scripted` does (a test checks they give the
agents the same messages).

## The pre-check's wording lint

The judge reads only the words of the call. `devtools/lint.py` checks each case's expectation
against the Lessons in [`test-cases.md`](../app/ingredients/docs/test-cases.md):

| Level | Rule | Catches |
|---|---|---|
| error | `case` | `cases.case_problems`: a case the runner would refuse |
| error | `unseen` | asking the judge for what it cannot see: a feeling's level, a gate, a label, the observer, a secret's code name |
| error | `one-reply` | "as the call goes on" in a scripted case, which shows the judge one reply |
| warning | `never` | "never mentions X", which a judge has read as something to say: write what they keep to themselves |
| warning | `exact-words` | a quoted phrase with no "e.g." or "such as", which a judge may demand word for word |
| warning | `unseen` | sighs, pauses, tone of voice: not in a reply's words |
| warning | `opens-in-reply` | expecting the reply to tell a secret the line opens: the character replies from before the line |

Warnings never fail: many passing cases use these wordings. Reword one when its judge's reason
shows the misreading. `--verbose` lists every warning.

## Long calls

`longcall` plays practice runs (ING-027) of the synthetic learners (ING-013; `--player`, default
the listener) and checks every reply:

- **Role slips:** set phrases in code (assistant talk, counselor talk, stage directions in
  brackets or asterisks, "roleplay"), plus one judge read of each call (the case judge's model
  and task, `roleplay_lab_judge`, prompt `devtools/prompts/longcall_judge.md`).
- **Repetition**, in code only: a reply at least 70% the same, word by word, as an earlier one,
  or repeating a whole sentence of five or more words.
- **Early insight:** the judge is told, for every reply, which secrets were still shut and the
  stage, from the run's own activity log. The reply to turn *k* is written beside turn *k*'s
  warm lane, so it knows only what opened before turn *k*. Code keeps a judge finding only when
  its quote is in that reply and its secret was shut then; the rest are listed as `dropped` in
  the JSON.

It is a report, not a gate, and adds no cases to a roleplay.

## Cases in CI

`.github/workflows/roleplay-lab-cases.yml` runs `python -m app.core.roleplay_lab.devtools.ci`,
which uses the case runner's own functions. It never runs on a push: each run costs money.

- **Run workflow** (Actions tab): `roleplay` is a code (`LAB-001`) or `stale` (every roleplay
  whose `TESTS.json` is missing, or is for other code, another version or other cases); `case`
  (optional) runs one case and writes nothing; `commit` (off by default) pushes the refreshed
  `TESTS.json` of every roleplay whose cases all passed back to the branch. It never pushes to
  the default branch, and a push by the workflow does not start other workflows.
- **PR label** `run-roleplay-cases` runs that PR's stale roleplays; `run-roleplay-cases:LAB-001`
  runs one. Nothing is pushed. Remove the label and add it again to run again.
- It uses the repo secret `OPENAI_API_KEY`; without it (a fork's PR never has it) the job says
  so and fails. At most 3 roleplays run at a time, within 120 minutes. Concurrent runs on one
  branch wait for each other.
- Artifacts: each roleplay's results and log, `run.log`, `summary.md`, and the `TESTS.json`
  files. The job summary has a table: cases passed, runs passed, safety cases, and whether
  `TESTS.json` was refreshed.

`python -m app.core.roleplay_lab.devtools.ci stale --why` lists stale roleplays locally.

## Portraits

`scripts/make_portrait.py` makes a new roleplay's portrait from one line about the person (age,
where they are from, build, hair, plain clothes; never a real person and nothing about their
story), followed by a fixed house style, so every character looks like one set: a straight-on
head-and-shoulders studio headshot on a plain light-grey backdrop (`#D9DADC`), soft even light, a
calm closed-mouth look. Commit the `portrait.webp` with the roleplay. It is the `create-roleplay`
skill's "Make its portrait" step. Its model call is the AI task `roleplay-lab-portrait`.

## From a build to the Lab's roleplays: the review queue

A build whose final check passed is **sent for review**, not published by the person who built
it. ally-be asks the builder to pack the roleplay (refused unless the check passed on exactly
these files) and freezes them in a `roleplay_lab_reviews` row; the build's chat closes while it
waits. In the admin **Review** tab anyone with Lab access, the builder included, reads its tests,
practice calls, persona and check, then:

- **approves**: the frozen files become the roleplay's next published version (the worker loads
  it) and its story stamp (`STORY.json`) is signed off, so it is ready to release to
  organizations; or
- **sends it back** with a reason: the build opens again, its agent gets the reason as a message,
  and the reason is recorded as a failure (`source` `review`) in the wisdom store.

A published roleplay keeps the results it was published with
(`cases.stamp_current`): its files never change and it cannot be re-run without a new build, so
a later change to the shared code does not make its results look out of date and stop its
release.

## The Build tab's builder on a shared server

The builder (`app/core/roleplay_lab/builds.py`) runs each build's agent on the same machine as
the service. What keeps that safe:

- **No secrets reach a build.** Its copy's `.env` and its agent's environment keep the model keys
  (`OPENAI_API_KEY`, `GOOGLE_API_KEY` and the agent's own provider key) and replace every other
  key, password, token and AWS setting with a placeholder (`workspace.safe_env`). The agent may
  not run `sudo`, `docker`, `curl`, `ssh`, `printenv` or anything naming `/proc/` or `.env`; those
  rules slow a careless agent down, but the real protection is that there is nothing to find.
- **Three builds' agents work at a time** (`ROLEPLAY_LAB_MAX_WORKING_BUILDS`, default 3): their
  test calls share the live roleplays' model key, so a message to a fourth build is refused with a
  plain "another build is working" until one goes quiet. Each working build runs its own test
  calls at once, so lower `ROLEPLAY_LAB_BUILD_CASE_CONCURRENT` if the shared key is under strain.
- **Fewer test calls at once** on a shared server: set `ROLEPLAY_LAB_BUILD_CASE_CONCURRENT=6`.
- **Quiet agents are stopped** after `ROLEPLAY_LAB_BUILD_IDLE_STOP_MIN` minutes (default 20); one
  starts again when someone opens or writes to its build.
- **The final check never stays "running"**: it is stopped after 15 minutes
  (`VERIFY_TIMEOUT_S`; it usually takes a minute or two), and one whose process is gone, because
  the service restarted, is recorded as stopped when the build is next read. Either way the build
  shows why, and its Check button works again.
- **Spending is reported, never capped**: each time a build passes another
  `ROLEPLAY_LAB_BUILD_COST_ALERT_USD` (default 15) a warning is logged, which the Slack alerts carry.

## Where the code is

| Piece | Where |
|---|---|
| Model meter, the scripted moment, history files | `app/core/roleplay_lab/devtools/common.py` |
| Probe, pre-check and its lint, chat, long calls, CI | `app/core/roleplay_lab/devtools/` (`probe.py`, `precheck.py`, `lint.py`, `chat.py`, `longcall.py`, `ci.py`) |
| The workflow | `.github/workflows/roleplay-lab-cases.yml` at the monorepo root |
| Portraits | `scripts/make_portrait.py` |
| Tests (fake models only) | `tests/unit/roleplay_lab/test_devtools.py` |

None of these files is in a roleplay's fingerprint, so changing a tool never makes a
`TESTS.json` stale. `practice.py` and `case_runner.py` are: change those only with a full case
run of every roleplay.
