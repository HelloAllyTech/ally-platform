A measure of whether the Lab is better at building roleplays than plain Claude Code, run on demand and with no human step. The trend over rounds is the measure of the moat: if what the Lab learns is worth keeping, the gap should grow.

## A round

The `builder-benchmark` skill runs a round when someone asks Claude Code for one. There are five private held-out briefs: roleplays that are never built for real, each with held-out cases written once. They live in the wisdom store (ING-033), never in the repository, and no builder ever sees the cases it is scored on.

For each brief, the roleplay is built twice, each in its own Claude Code cloud session (not GitHub Actions, whose logs are public):

- **the full system**: the ingredients, lessons, journals, cookbook, skills and the store;
- **plain Claude Code with the Lab runtime only**: a checkout stripped of every ingredient, roleplay, lesson, journal, skill and the store, and of git history (`benchmark.py strip`).

## Scoring

Both builds are scored the same way, black-box and automatically: the brief's held-out cases (played calls and scripted counselor lines, judged by the test-case judge), practice-player calls judged by the realism judge (ING-031), and cost. A build that fails cases gets up to three tuning rounds, told only each failing case's title and the judge's words. A round reports, per side: the first-try pass rate, tuning rounds to pass, realism, and cost, with a plain statement of whether each difference is real for the number of cases. It is stored in the ledger as a benchmark round.

`poetry run python -m app.core.roleplay_lab.wisdom.benchmark score --cls <module:Class> --brief <brief.json> --arm full --out score.json`

`poetry run python -m app.core.roleplay_lab.wisdom.benchmark round score*.json --record`

## Rules

- Briefs, held-out cases and round numbers never go in the repository, the wiki or a pull request.
- A brief and its cases are written once, so rounds compare.
- While the realism judge is uncalibrated, a round says so.

## Lessons

None yet.

## Journal

Every revision tried, newest first, shipped or not.

### ING-035-REV1 · 1.0.0 · unmeasured

- **Tried:** First version: five private briefs with black-box held-out cases, two builds per brief in separate cloud sessions, automatic scoring and up to three tuning rounds, the round stored in the ledger.
- **Because:** Nothing showed whether the Lab's ingredients and wisdom make it better at building roleplays than Claude Code on its own.
- **Expected:** The full system passes more held-out cases first time, needs fewer tuning rounds and sounds more real, and the gap grows as the store grows.
- **Result:** Unmeasured: the numbers are kept in the ledger, round by round.
- **Learned:** Nothing yet.
