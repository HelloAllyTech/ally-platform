# Roleplay Lab: the wisdom store

**Purpose.** How the Roleplay Lab keeps what only Ally collects about building roleplays, privately,
and how Claude Code uses it to build better roleplays than it could alone: staff ground truth, the
evidence ledger, failures that become cases, side-by-side variants and the builder benchmark. Read
[`roleplay-lab.md`](roleplay-lab.md) first.

---

## Why a store

This repository is public. Everything the Lab learned used to live in it: every roleplay's
`JOURNAL.md`, every ingredient's Lessons, the cookbook. The **wisdom store** moves that, and the
new data below, into ally-be's database, where only Lab staff and their Claude Code keys can read
it. The repository keeps what builds, runs and CI need: code, prompts, test cases, and the ids and
statuses of revisions and lessons (pointers). This page describes how the store works; what it
holds is never written here, in the wiki or in a pull request.

```
admin run review ──ratings, turn labels──► ally-be  roleplay_lab_* tables (src/roleplay-lab/wisdom/)
Claude Code ──Ally MCP (amk_ key, Lab ticked)──► read tools: lessons, golden lines, failures, gold set…
            ──the same, with Lab write─────────► write tools: revisions, lessons, evidence, failures,
                                             experiments, briefs, judge verdicts, import
wisdom commands (app/core/roleplay_lab/wisdom/) ── same MCP over HTTP (client.py)
```

## The five pieces

| Piece | What | Where |
|---|---|---|
| Staff ground truth | In a run's saved conversation, staff rate each character line **real** or **not real** (with a reason: invented detail, too polished, out of character, opened up too fast, repetitive, other + a note) and label a counselor turn with the micro-skill behaviours they heard (ING-001). Any staff member's rating counts the same: no rater role, no sampling. Lines rated real and never not real are **golden lines**, searchable by situation. Staff turn labels are the **gold set** for the skill observer (ING-002) and the judges, reported as agreement per behaviour | ally-be `roleplay_lab_line_ratings`, `roleplay_lab_turn_labels`; admin run review |
| Evidence ledger | Revisions and lessons (ING-025) as records with evidence and counter-evidence (runs, cases, signals, ratings, failures, variants, benchmark rounds), a confidence and a re-check flag | `roleplay_lab_ledger_entries`, `roleplay_lab_evidence` (ING-033) |
| Failures become cases | Every failure, from wherever it was found, is a classified record in one taxonomy; a kind that recurs across roleplays sharing an ingredient proposes a shared case for it | `roleplay_lab_failures`; `app/ingredients/shared_cases.py` (ING-032) |
| Side-by-side variants | Two versions of a roleplay or an ingredient played by AI practice players only, compared with a plain statement of whether the difference is real | `wisdom/variants.py` (ING-034); `roleplay_lab_experiments` |
| Builder benchmark | Private held-out briefs built twice (full system, plain Claude Code) in cloud sessions and scored automatically; the trend over rounds is the moat's measure | `wisdom/benchmark.py`, the `builder-benchmark` skill (ING-035); `roleplay_lab_benchmark_briefs`, `roleplay_lab_experiments` |

Variants and benchmark rounds run **two judges** (`MODEL` and a different `SECOND_MODEL`, same prompt): a line counts only when both agree, and a line they split on is **contested**: reported as a count, in no score and no lesson.

Plus the **realism judge** (ING-031): a model call that rates a character line real or not real
with a reason, calibrated against staff ratings, which lets variants and the benchmark run with no
human. Until enough staff-rated lines are compared it is reported as **uncalibrated**.

Nothing from the store is added to a live call: golden lines and lessons are for builders and
judges. Latency is the product (`CLAUDE.md`).

## Situations

A rated line keeps the **situation** it was said in, read from the run's log when it is rated:
the counselor line before it, how the character's mind took that line (`landed`), the stage, every
feeling's value, the gate feeling, and the behaviours the observer labelled in that turn. Golden
lines and failures are searched by it: `feeling: "trust:low"` (low below 0.34, high from 0.67),
`stage`, `landed`, `behaviour`, and words in the counselor's line.

## The ledger

A **revision** (`LAB-002-REV4`, `ING-005-REV2`) has the five lines of ING-025 (Tried, Because,
Expected, Result, Learned), a version and a status. A **lesson** (`ING-005-L1`; the cookbook's are
`ING-017-L…`) has Do, Because, From, Seen in (and Ingredients), and a status `active` or
`retired`. Each has **tags** (roleplay, ingredient and skill codes named in its text, plus the
feelings and failure kinds the writer gave), which retrieval matches on.

**Confidence** is computed from evidence: (for + 1) / (for + against + 2), so one supporting run
gives 0.67, not certainty. A lesson is flagged for **re-check** when it has no evidence, when it
has as much evidence against as for, or when its newest supporting evidence is older than 90 days.
Evidence is dated by what it is (a run by its start), not by when it was written down.

## The read audit

Runs hold raw play (counselors' released calls as well as staff and practice runs). Every read of a run's
saved conversation, by an agent through `read_lab_run` or `read_lab_conversations` or by staff in the admin
run view, is written to `roleplay_lab_read_audit` (who, when, which tool, which runs) **before** the
conversation is returned; if the record cannot be written, nothing is returned. `lab_read_audit` (Lab write
key) shows the newest reads. The log holds run references only.

## The curator

A daily job (03:15 UTC, one replica, no model spend) and the `run_lab_curator` tool keep the lessons
organised on their own: it **retires** a lesson measured to hurt (`lab_lesson_impact`: scored builds given it
passed clearly fewer cases than builds without it, 5 or more on each side) and all but the best of lessons that
say the same words. Each retirement adds its reason as counter-evidence, written under the key `curator`.
It retires at most a fifth of the active lessons, and at most 5, per run, hurtful first, so one bad signal
cannot empty the store. Retired lessons drop out of briefing packs and `find_lab_lessons`; saving the lesson
as `active` again with `record_lab_lesson` restores it.

## Failures

The taxonomy: `invented_detail`, `too_polished`, `out_of_character`, `opened_too_fast`,
`stayed_closed`, `repetitive`, `ignored_counselor`, `leaked_secret`, `broke_role`,
`wrong_reaction`, `observer_mislabel`, `report_wrong`, `slow_reply`, `safety`, `other`, and
`not_a_failure` (closes an inbox item; never counted).

| Source | How it becomes a record |
|---|---|
| A "not real" rating | At once, with the rating's reason as its kind (rating it real again removes it) |
| Staff feedback and comments | They wait in `lab_failure_inbox`; Claude Code classifies each with `record_lab_failure` |
| A failing test case | `python -m app.core.roleplay_lab.wisdom.failures --cases LAB-002` |
| A long-call slip (`devtools.longcall --out`) | `… failures --longcall report.json` |
| A variant or a benchmark | Recorded by whoever ran it, with `record_lab_failure` |

The same source and reference is recorded once. When one kind is recorded **3 or more times
across 2 or more roleplays that pin the same ingredient** (in the last 180 days),
`lab_failure_summary` proposes a shared case for that ingredient. Claude Code reviews it and, if it
holds, writes it in `app/ingredients/shared_cases.py` (ING-032): cases stay code in the repository,
run for every roleplay pinning the ingredient (`… wisdom.shared_runner LAB-002`).

## The MCP tools

Read tools (any Lab key):

| Tool | What |
|---|---|
| `find_lab_lessons {roleplay?, ingredient?, skill?, feeling?, failureKind?, text?, kind?, recheckOnly?}` | Lessons (or revisions) that match a situation, best first, with confidence, re-check and evidence counts |
| `read_lab_ledger {ref}` | One entry with all its evidence and counter-evidence |
| `list_lab_revisions {target, status?}` | A journal, with prose and evidence, and the next free id |
| `find_golden_lines {code?, ingredient?, feeling?, stage?, landed?, behaviour?, text?}` | Golden lines with their situations |
| `find_lab_failures {kind?, code?, ingredient?, source?, since?, …situation}` | Failure records |
| `lab_failure_summary {sinceDays?}` | Failures by kind, roleplay and source, and shared-case proposals |
| `lab_failure_inbox` | Feedback and comments waiting to be classified |
| `lab_gold_set {code?, behaviour?, withTurns?}` | The observer's agreement with staff labels per behaviour (agreement, kappa, precision, recall; `tooFew` under 10) |
| `lab_judge_calibration` | Each judge's agreement with staff; `uncalibrated` under 30 lines |
| `list_staff_rated_lines {judge?, judgeVersion?}` | Lines staff agree about, with the call before them |
| `list_lab_experiments {kind?, subject?, withResults?}` | Variants (`VAR-n`) and benchmark rounds (`BENCH-n`) |
| `get_lab_briefing {roleplay?, ingredient?, skill?, feeling?, failureKind?, text?, limit?}` | The ranked briefing pack for a task (lessons measured to hurt left out, recurring failures) and a briefing id `BRF-n`; the pack is logged |
| `lab_play_digest {code?, sinceDays?}` | Where real play is going wrong, per roleplay, with no conversation text: counselor and staff runs, share of counselor runs that ended, end reasons, failure kinds, worst first. Read it first, then open the worst roleplay's runs (audited) |
| `lab_lesson_impact` | Per lesson: scored builds with and without it, mean share of cases passed, verdict (`helps`, `hurts`, `no_difference`, `too_few`); correlation, not proof |

Write tools need an Ally MCP key made with **Lab write** ticked (profile menu → Connect Claude
Code); a key without it is not even offered them. Every write records the key and its owner:
`record_lab_revision`, `record_lab_lesson`, `add_lab_evidence`, `record_lab_failure`,
`record_lab_experiment`, `run_lab_curator` (dry run by default), `lab_read_audit`, `record_briefing_outcome` (passed of total for a `BRF-n`), `save_benchmark_brief`, `list_benchmark_briefs` (private, so behind
Lab write), `record_judge_verdicts` and `import_lab_wisdom`.

## Commands (from `ally-ai-learn`, with the worker's `.env`, `ALLY_MCP_URL` and `ALLY_MCP_KEY`)

```bash
poetry run python -m app.core.roleplay_lab.wisdom.variants LAB-002 --a origin/master --b WORKTREE --runs 10 --record --revision LAB-002-REV4
poetry run python -m app.core.roleplay_lab.wisdom.calibrate --case-judge
poetry run python -m app.core.roleplay_lab.wisdom.goldset LAB-002
poetry run python -m app.core.roleplay_lab.wisdom.failures --cases LAB-002
poetry run python -m app.core.roleplay_lab.wisdom.shared_runner LAB-002
poetry run python -m app.core.roleplay_lab.wisdom.benchmark round <scores…> --record
```

Each prints its model cost. Their model calls are labelled `roleplay_lab_realism` (the realism
judge), `roleplay_lab_practice` and `roleplay_lab_judge`, all with AI task registry rows.

## Saving what a session learns

Claude Code writes to the store as it works: the closing steps every Lab skill follows, the check for a
**Lab write** key, the rule that lesson text lives only in the store (the repo gets the pointer heading),
and the Stop hook that blocks finishing when a roleplay or ingredient changed with nothing recorded are in
[`roleplay-lab-save-learnings.md`](roleplay-lab-save-learnings.md).

## Moving the journals' prose out of the repository

In this order, so nothing is lost and nothing private lands in a file:

1. **Deploy** this change. The worker serves `GET /api/v1/roleplay-lab/wisdom` (its journals and
   lessons, read from its own files); ally-be has the store.
2. **Import** from the deployed worker: `import_lab_wisdom {dryRun: true}`, then without
   `dryRun`, with a Lab write key. It never reads a migration or seed, and it is idempotent: an
   entry written since through the MCP is left alone.
3. **Confirm**: `list_lab_revisions` for each roleplay and ingredient shows every revision with its
   prose.
4. **Then**, in a follow-up pull request, replace each entry in the repository with its pointer
   (the heading alone; a lesson's pointer is `### ING-005-L1`). The journal checks keep working on
   pointers: every change is still a recorded, versioned revision.

What was already pushed stays in git history; the store is private from here on. **Done:** the
import ran (161 revisions and 8 lessons, checked field by field against the repo before anything was
removed) and the repository's journals and lessons are now pointers. From here a new revision is a
heading in the repo and a `record_lab_revision` in the store, and `test_the_repos_journals_export`
fails if any prose comes back.
