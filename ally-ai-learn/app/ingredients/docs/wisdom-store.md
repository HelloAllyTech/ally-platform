Where the Lab keeps what only Ally collects about building roleplays. It is private: it lives in ally-be's database, not in this repository, which is public. Claude Code reads it, and writes to it with a key that has write scope, through the Lab's MCP.

## What it holds

- **Staff ground truth.** In a run's saved conversation, staff rate each character line real or not real, with a reason, and label counselor turns with the micro-skill behaviours they hear (ING-001). Every staff member's rating counts the same. Lines rated real and never not real are **golden lines**, searchable by situation: a feeling and its level, the stage, how the counselor's last line landed, what the counselor just did. Staff turn labels are the **gold set** the skill observer (ING-002) and the judges are checked against, reported as agreement per behaviour.
- **The evidence ledger.** Revisions and lessons (ING-025) as records with their evidence and counter-evidence: runs, case results, signals, ratings, failures, variants, benchmark rounds. Each lesson has a confidence from its evidence, and is flagged for a re-check when its newest supporting evidence is old or when it is contradicted.
- **Failures.** Classified records in one taxonomy, from wherever they were found; recurring ones propose shared cases (ING-032).
- **Experiments.** Variant results (ING-034) and builder-benchmark rounds (ING-035), with their numbers and verdicts, and the benchmark's private held-out briefs.
- **Judge calibration.** The realism judge's (ING-031) verdicts on staff-rated lines.

## How builders use it

Before building or changing a roleplay, Claude Code **retrieves** what fits its situation instead of reading whole docs: `find_lab_lessons` by ingredient, skill, feeling or failure kind; `find_golden_lines` by situation, as examples of how a real caller sounds; `find_lab_failures` for what went wrong before. Golden lines and lessons are for builders and judges only: nothing from the store is added to a live call.

## The repository keeps pointers

The journals and Lessons in this repository keep the ids, versions and statuses the checks need; the prose of each revision and lesson moves to the store. A one-time import reads them from the deployed worker (`import_lab_wisdom`), never from a migration or seed, and the prose is removed from the repository only once the import is confirmed. What is already public stays in git history.

## Commands

- `python -m app.core.roleplay_lab.wisdom.goldset LAB-002`: re-run the current observer on the gold set.
- `python -m app.core.roleplay_lab.wisdom.calibrate`: calibrate the judges (ING-031).
- `python -m app.core.roleplay_lab.wisdom.failures --cases LAB-002`: record failing cases (ING-032).

## Lessons

None yet.

## Journal

Every revision tried, newest first, shipped or not.

### ING-033-REV1 · 1.0.0 · unmeasured

- **Tried:** First version: ratings and turn labels in the run review, golden lines, the gold set, the evidence ledger with confidence and re-check, failure records and their inbox, experiments and briefs, judge calibration; read and write tools on the Lab's MCP, writes recorded under the key's owner.
- **Because:** The repository is public, so every journal, lesson and persona in it was readable by anyone, and nothing measured whether what the Lab learns makes it better than plain Claude Code.
- **Expected:** Builders retrieve lessons, golden lines and failures for their situation, and the builder benchmark's trend shows the system pulling ahead as the store grows.
- **Result:** Unmeasured: the store is new and empty until staff rate runs and the import runs.
- **Learned:** Nothing yet.
