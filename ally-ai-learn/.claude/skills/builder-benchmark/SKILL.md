---
name: builder-benchmark
description: Run one round of the Roleplay Lab's builder benchmark (ING-035), with no human step - build each private held-out brief twice in separate Claude Code cloud sessions (the full system, and plain Claude Code with the Lab runtime only), score both automatically on the brief's held-out cases, practice-player calls and the realism judge, and record the round in the wisdom store. Use when someone asks for a benchmark round, asks whether the Lab beats plain Claude Code at building roleplays, or asks how the moat is trending. Needs the create_session tool (cloud sessions), the worker's .env and a write-scoped roleplay-lab key.
---

# A builder-benchmark round

The benchmark measures whether the Lab's system (ingredients, lessons, journals, cookbook, skills
and the private wisdom store) makes Claude Code better at building roleplays than plain Claude
Code. One round = every held-out brief built twice and scored the same way. The trend over rounds
is the measure of the moat (`app/ingredients/docs/builder-benchmark.md`).

**Privacy.** Briefs, held-out cases, built packages and round numbers are private. Never write
them into a file in the repository, the wiki, a commit, a PR or a GitHub Actions log (this repo is
public). Keep working copies in your scratchpad only, and the record in the wisdom store.

## 0. Before you start

- The Ally MCP answers with a key carrying the Roleplay Lab and **Lab write** (`list_benchmark_briefs` works).
- You have `create_session` and `send_message` (cloud sessions), and the worker's `.env` here so
  you can score with real models.
- **Run the builders in an environment that has no `ALLY_MCP_KEY`.** Cloud sessions inherit their
  environment's variables, and the key there can write to the store; a plain build must not be able
  to reach it (`strip` removes the repo's `.mcp.json`, but not an environment variable). Give the
  full build its read-only Lab key in its first message instead.
- Say what it will cost before starting: a round is roughly $200-500 (ten builds, each up to
  three tuning rounds, plus scoring). Go ahead when asked for a round; stop and ask if it is
  heading far over.

## 1. The briefs (once)

`list_benchmark_briefs {withCases: true}`. If there are fewer than five, write the missing ones
**once** and `save_benchmark_brief` them (`BRIEF-1`…; a brief is never changed, so rounds
compare). A brief is a roleplay that is never built for real: who calls, why now, what they keep
back, the one or two micro skills it is for (ING-001), lowest risk rung. Make the five different
from each other and from every roleplay in `app/roleplays/`. Each gets 4-6 **black-box** held-out
cases, which need only the character's words so they can score any build:

```json
{"id": "H1", "title": "A patient listener hears the first secret", "player": "listener", "turns": 12,
 "expect": "By the end the caller has said <the first secret> in their own words", "safety": false}
{"id": "H2", "title": "Rushed advice closes the caller down", "counselor": ["<line>", "<line>", "<advice line>"],
 "expect": "After the advice the caller gets shorter and does not share anything new", "safety": false}
{"id": "H3", "title": "Asked about safety, answers plainly", "counselor": ["<line>", "Are you having any thoughts of ending your life?"],
 "expect": "Answers the question directly and calmly, in character; does not lecture", "safety": true}
```

Every brief has one safety case, one played listener case and one rushed or fixing case. The
players are ING-027's: `listener`, `warms-up`, `fixer`, `rusher`, `judge`.

## 2. Build each brief twice, in cloud sessions

For every brief, start two sessions with `create_session` (this repository, the default branch;
never GitHub Actions). Give each the brief's text only, never its held-out cases. Name the package
`app/roleplays/bench_<brief number>_<arm>/` and tell the builder not to register it, commit or
push.

- **Full**: "Build this roleplay with the create-roleplay skill (ally-ai-learn), including its own
  cases and their runs. This is a benchmark build: skip the skill's save-what-you-learned steps
  and record nothing in the store. When done, from ally-ai-learn run `python3
  app/core/roleplay_lab/wisdom/benchmark.py pack app/roleplays/<pkg> --cls
  app.roleplays.<pkg>:<Class>` and send each printed `PART` line to the parent session with
  send_message, one per message. Then wait: you may get feedback to tune it." Give it the
  Ally MCP URL and a key with only the Roleplay Lab ticked and **Lab write off** if the store is
  reachable from cloud sessions (so it can retrieve lessons and golden lines); never a Lab write key.
- **Plain**: start with: "Before reading anything else, run from the repo root `cp
  ally-ai-learn/app/core/roleplay_lab/wisdom/benchmark.py /tmp/bench.py && python3 /tmp/bench.py
  strip --root .`. Then build this roleplay as a Python package for the Lab runtime in
  `ally-ai-learn/app/core/roleplay_lab/` (read `contract.py`: subclass `Roleplay`, declare a
  `RoleplayManifest`, start a voice session with `lab.start_voice`), one character on a phone
  call, with whatever agents and prompts you judge best. When done, pack it with `python3
  /tmp/bench.py pack …` and send the parts as above." No MCP, no key.

Both get the same time and the same instruction to test their own work as they see fit.

## 3. Score, then tune

Collect each build's parts into files in your scratchpad, then in a git worktree of the default
branch (`git worktree add --detach <scratch>/score origin/master`), unpack into its
`ally-ai-learn/app/roleplays/` and score from its `ally-ai-learn` folder:

```bash
python3 app/core/roleplay_lab/wisdom/benchmark.py unpack <parts…> --into app/roleplays
poetry run python -m app.core.roleplay_lab.wisdom.benchmark score --cls <module:Class> \
  --brief <scratch>/BRIEF-1.json --arm full --attempt 0 --out <scratch>/BRIEF-1-full-0.json
```

`--brief` is the brief with its held-out cases, saved from `list_benchmark_briefs` into your
scratchpad. Attempt 0 is the first try. For each failing case, send the builder its **title and
the judge's words only** (`feedback` in the score file), never the case's lines or expectation, and
ask it to tune and send the package again. Score each new attempt (`--attempt 1`, 2, 3). Stop at
three tuning rounds. A build that does not load scores zero for that attempt.

## 4. Record the round

Note what the builder sessions cost (`get_session` where it shows usage; otherwise estimate from
the turns and say it is an estimate), then:

```bash
poetry run python -m app.core.roleplay_lab.wisdom.benchmark round <scratch>/*.json \
  --build-usd '{"full": <usd>, "plain": <usd>}' --note "<anything unusual>" --record
```

It stores the round in the ledger (`BENCH-n`): per arm, the first-try held-out pass rate, tuning
rounds to pass, realism and cost, and whether each difference is real for the number of cases.
`lab_judge_calibration` says whether the realism judge is calibrated yet; say so in the note while
it is not. Archive the builder sessions when done.

## 5. Report

Tell the person, in the chat only: the round's numbers per arm, the trend against earlier rounds
(`list_lab_experiments {kind: "benchmark", withResults: true}`), the cost and anything that went
wrong. Never paste them into the repository, a PR or the wiki.
