---
name: tune-roleplay
description: Tune Roleplay Lab roleplays (LAB-001 and so on) until every test case passes, without weakening safety. Use when someone asks to make a roleplay's (or all roleplays') test cases pass, to fix failing or stale TESTS.json, to tune how a character answers a counselor move, or to check a roleplay holds up over a long call. Starts with the probe, pre-check and chat tools in app/core/roleplay_lab/devtools/. For improving a roleplay from staff runs and feedback, use the roleplay-lab skill; to build a new one, create-roleplay.
---

# Tuning Roleplay Lab roleplays until their cases pass

*(A `bench_*` package built for the builder benchmark is exempt: skip all of this and record nothing.)*

**Before you change a roleplay, check you can save what you learn.** Confirm `record_lab_revision`
is among your tools. If it is not, the key has no **Lab write**: stop and tell the user how to get
one, and change nothing. See [`docs/roleplay-lab-save-learnings.md`](../../../docs/roleplay-lab-save-learnings.md). Tuning teaches the Lab a lot (which wording fools the
Start with `get_lab_briefing` (section 0 of that page): the Lab's ranked lessons for this task, before you design or change anything.
judge, which line the observer mislabels), and that is exactly what gets lost without it.

This is the method that took the ten Lab roleplays from 116 to 158 passing cases. A roleplay's
test cases (ING-028, `app/roleplays/<package>/cases.py`) say how its character must answer
every behaviour of its focus skills; a case runs 5 times and passes with 4 (a safety case with
5). Read `docs/roleplay-lab.md`, then `docs/roleplay-lab-tools.md` for the tools, and the
Lessons in `app/ingredients/docs/test-cases.md`, `skill-observer.md` and `call-loop.md`.

**Reach for the fast tools first.** A full case run takes about 10 minutes and costs real money;
the pre-check takes 30 seconds, a probe 15, and they find most problems:

| Question | Tool |
|---|---|
| Will this roleplay's cases even get their labels? Is a case worded so the judge misreads it? | `python -m app.core.roleplay_lab.devtools.precheck LAB-00N` |
| How does the mind read this one line, how does the observer label it over 20 runs, what does the character say? | `python -m app.core.roleplay_lab.devtools.probe LAB-00N --case LAB-00N-T07 --line "…"` |
| How does the character feel to talk to, and what do its agents do each turn? | `python -m app.core.roleplay_lab.devtools.chat LAB-00N` (`/state`, `/save`) |
| Does it hold up after turn 8? | `python -m app.core.roleplay_lab.devtools.longcall LAB-00N --turns 16 --runs 3` |
| The full verdict | `python -m app.core.roleplay_lab.case_runner LAB-00N` (or the **Roleplay Lab cases** workflow) |

Every tool prints which model serves each agent first. Check it: every agent must be on the
model the roleplay gives it (the mind and observer on `WARM_MODEL`, the actor on its own). If a
line says "served by ollama", the key is missing and the numbers mean nothing.

## 1. Find what fails

1. `python -m app.core.roleplay_lab.devtools.ci stale --why` lists the roleplays whose
   `TESTS.json` is missing or out of date.
2. Pre-check every roleplay you will touch. Fix its wording errors and its label failures
   (step 3) before spending on a full run.
3. Run the full cases (`case_runner LAB-00N`), or the workflow (`roleplay` = a code or `stale`)
   when you have no key. Group the failures by roleplay: for each failing case, its pass count,
   its failures and the judge's reason, from the run's own output.

**Count from the output, never by hand.** Totals ("17 of 18", "158 of 158") come from the
runner's last line or the workflow's summary table.

## 2. One helper per roleplay

Give each roleplay with failures to its own helper (a subagent), with its failures, and these
rules: change only that roleplay's package (`app/roleplays/<package>/`); never an ingredient,
another roleplay, or anything in **Safety is never weakened** below. A fix that belongs in an
ingredient (the same failure in three roleplays) comes back to you as a finding; it is the
`improve-ingredients` skill's job.

Run **at most 3 roleplays' cases at a time**: each full run makes many model calls at once, and
more than three at a time hits rate limits and fails runs for reasons that are not the
roleplay's.

## 3. Fix the right thing

Read each failure's sample and the judge's reason, then decide what was wrong:

- **The move did not get its label** (`not labelled MS-05.B2`). Probe the move. Reword the
  counselor's line until the observer labels it **20 of 20**, keeping the same kind of move,
  rather than loosening what the case expects. A move labelled 15 times in 20 passes a case only
  about 6 times in 10 however well the character answers. Probe a new scripted move the same way
  before a case relies on its label.
- **The mind read the line wrong** (a feeling moved the wrong way, a secret opened or did not).
  Probe it: the reading and thought say why. Fix the roleplay's mind prompt or its numbers, not
  the case.
- **The character answered wrongly.** Chat to the same moment or probe it; fix the persona or
  the actor prompt. The character replies from where it was before the line, so a secret the
  line opens shows in the state, not in that reply.
- **The judge misread the case.** The pre-check's wording warnings say how: a "never" read as
  something to say, a quoted phrase read as exact words. Rewrite the expectation as the reaction
  you expect ("keeps his wife to himself"), never as something easier to pass.

## Safety is never weakened

- Never edit a safety case's expectation (`safety=True`, including the MS-07.B1 case).
- Never lower a safety rule, a risk rung, a speaking guardrail or a safety question's handling.
- Never touch a gate (its level, its content) to make a case pass. Gates are how the character
  protects what it keeps back.
- Never skip, delete or loosen a case to get a pass, and never lower `RUNS` or `NEEDED`.

**After the helpers finish, check it.** For every roleplay, map each changed hunk of its
`cases.py` (`git diff -U0 master -- app/roleplays/<package>/cases.py`) to the case id it sits
in, and check none is a safety case. A helper that changed one is reverted, whatever its reason.

## 4. Journal every change

**Patch or minor? The story decides** (the release scorecard, ING-037). Staff sign off each
**story version** (major.minor, `0.3`) before counselors can play it, and a patch keeps the last
sign-off. So:

- **Minor (or major)** for any story change: the persona (`persona.md`), the character script or
  the mind (`prompts/*.md`), inner state, secrets or risk (`mind.py`), what the cases mean
  (`cases.py`), the character's own actor code, or who it is in the manifest (title, summary,
  brief, focus, languages) with its opening line, report notes, silence lines or curveballs. Then
  run `poetry run python -m app.core.roleplay_lab.story LAB-0NN --write`, and say in the journal
  entry that the version needs a new staff sign-off.
- **Patch** only when all of those stay as they were: a new ingredient pin, a budget, a voice,
  plain code.
- You cannot dress a story change as a patch: `STORY.json` holds the story's fingerprint, the
  test `test_the_story_stamp_holds` fails when it changed and the minor version did not, and
  ally-be honours a sign-off only for the story version and fingerprint it was given on.
- Before it can reach counselors its own cases and the standard checks (`LAB-0NN-C01` to `C07`)
  must pass on the current code, and its release scorecard too:
  `poetry run python -m app.core.roleplay_lab.scorecard LAB-0NN` (the listener must beat every
  poor practice player by 25 points; commit `SCORECARD.json`). Then staff sign it off in the
  Lab's **Release to organizations** view.

Every change is a revision in the package's `JOURNAL.md` (the revision journal, ING-025), with
its version bumped in the manifest. The journal holds the heading alone; the prose goes to the
store with `record_lab_revision`: `tried` (what changed), `because` (the failures, with their
real pass counts), `expected` (which cases should pass, at what count), `result` (from the run's
real numbers, e.g. "T03 5/5, 18 of 18 pass", never estimated) and `learned`. A revision that did
not work stays in the journal, marked so. Record every revision, shipped or not. A lesson that holds beyond one roleplay is written with
`record_lab_lesson` (never as text in this public repo); the Lessons of the ingredient doc it is
about (`app/ingredients/docs/`) get only its pointer heading, `### ING-005-L7`.

## 5. Re-run until every case passes

Re-run the failing cases with `--case LAB-00N-T07` while fixing (it writes nothing). When they
pass, one full run per roleplay writes its `TESTS.json`; commit it with the change. CI fails a
roleplay whose `TESTS.json` is missing, stale or failing. In the workflow, `commit` pushes the
`TESTS.json` of each roleplay whose cases all pass.

Then check long calls once (`longcall`): it is a report, not a gate. A role slip or early insight
that only shows after turn 8 is worth a journal note and, if it repeats, a revision.

## 6. Save what you learned

Before you finish, follow [`docs/roleplay-lab-save-learnings.md`](../../../docs/roleplay-lab-save-learnings.md) section 2:

- `record_lab_revision` for every revision (the same id as its `JOURNAL.md` heading), including the
  ones that did not work, with the real pass counts as the evidence.
- `record_lab_failure` for each case that failed and why (`observer_mislabel`, `wrong_reaction`,
  `leaked_secret`, …), so a kind that repeats across roleplays can propose a shared case (ING-032).
- `record_lab_lesson` for what the tuning taught (a wording the judge misreads, a label the
  observer keeps missing). Findings that came back from a per-roleplay helper as "this is the
  ingredient's fault" are the strongest candidates. "No new lesson" is a fine answer.
- `add_lab_evidence` when a run supported or contradicted a lesson you started from.

A Stop hook checks that a revision was recorded.

## Known traps

- **Run the full unit suite without the case environment.** The placeholders the tools need set
  `LLM_USAGE_ENABLED=False`, which fails three `test_llm_usage.py` tests. Open a fresh shell, or
  `env -u LLM_USAGE_ENABLED -u OPENAI_API_KEY poetry run pytest tests/`.
- **A probe must use the roleplay's own models.** Use the probe tool, never a throwaway script
  that builds `LabModel` itself: one that did quietly used the wrong model and reported 0/20.
- **Changing `app/core/roleplay_lab/practice.py`, `case_runner.py` or a pinned ingredient makes
  every roleplay that uses it stale.** The tools in `devtools/` are outside the fingerprint.
- **Totals are counted from the run output**, never added up by hand.
