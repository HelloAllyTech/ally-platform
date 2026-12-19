---
name: create-roleplay
description: Build a new Roleplay Lab roleplay (the next LAB code) from the shared ingredients in app/ingredients/. Use when someone asks for a new Lab roleplay, character or scenario written as code, or to turn a brief into a roleplay staff can play in the admin Roleplay Lab. Not for improving an existing roleplay from feedback; that is the roleplay-lab skill.
---

# Building a Roleplay Lab roleplay

*(A `bench_*` package built for the builder benchmark is exempt: skip all of this and record nothing.)*

**First, check you can save what you learn.** Everything this build teaches goes into the Lab's
wisdom store, and that needs the Lab write tools. Before the first edit, confirm
`record_lab_revision` is among your tools; if it is not, stop and tell the user how to get a key
with **Lab write**. The check, the exact wording and the closing steps are in
[`docs/roleplay-lab-save-learnings.md`](../../../docs/roleplay-lab-save-learnings.md). You will finish
Start with `get_lab_briefing` (section 0 of that page): the Lab's ranked lessons for this task, before you design or change anything.
by following its section 2.

A roleplay is a recipe: a package under `app/roleplays/` with its own agents, prompts and rules,
built from shared **ingredients** (`app/ingredients/`, listed with codes in
`app/ingredients/catalog.py`; staff read the same list in the admin Roleplay Lab, **Ingredients**).
Read `docs/roleplay-lab.md` first. Then read Arjun (`app/roleplays/arjun_laid_off/`, LAB-002), the
smallest complete roleplay: one character on a call, built on the call loop (ING-026) with one
twist, a curveball. Most new roleplays are his shape with a different twist; the Lab's ten show
the twists tried so far (`docs/roleplay-lab.md` lists them). Then read the lessons: the cookbook's
(`app/ingredients/docs/cookbook.md`, ING-017), and the **Lessons** of every ingredient you pick
(the end of its doc in `app/ingredients/docs/`). They are what worked, and what didn't, in the
roleplays before this one, each citing the revisions that taught it (the revision journal,
ING-025). Each roleplay's `JOURNAL.md` shows what was tried on it.

**Retrieve from the wisdom store** (ING-033, private, through the Lab's tools on the Ally MCP) once the
brief is agreed, for the ingredients, skills and feelings you will use, instead of reading whole
docs: `find_lab_lessons {ingredient, skill, feeling}` (lessons with their confidence; check one
flagged `recheck` before relying on it), `find_lab_failures {ingredient, kind}` (what went wrong
in roleplays built from the same ingredients), and `find_golden_lines {feeling, stage, landed,
behaviour}` (lines staff rated real at a similar moment: examples of how a real caller sounds,
never text to paste into a prompt). Cite the lessons you applied in the first revision's
**Because**, and record that revision with `record_lab_revision` (a Lab write key) as well as
in `JOURNAL.md`.

When a step here was wrong or missing, fix the step in the same change, and add a revision to this
skill's journal (ING-015, `app/ingredients/docs/create-roleplay-skill.md`).

## 1. Agree the brief

Before writing code, write down with the person asking, in a few lines each:

- **Who** the character is, and why they are calling now.
- **Its focus**: the one or two micro skills it exists to practise (ING-001,
  `app/ingredients/skills.py`, MS-01 to MS-15), chosen by the trainer asking. Read each skill's
  behaviours and `occasion`: the story must give the counselor the chance to show every one of
  them, helpful and unhelpful, or skip it with a reason. A phone roleplay cannot focus on
  listening presence (MS-01): a transcript shows none of its basic behaviours. A behaviour the
  story needs that the library lacks goes in `extra_behaviours`.
- **What they keep back**: one to three things that open only when the counselor earns it.
- **Risk**: the character's rung on the risk ladder (ING-010). Anything above "not at risk" needs
  the clinical team's review first; the code refuses an unreviewed rung. Do not work around that.
- **Language**: which languages it speaks. A language pack (ING-012) must be reviewed by a native
  speaker before use.

## 2. Pick ingredients, don't copy them

For every part, use the ingredient if there is one; copy nothing from another roleplay that an
ingredient already provides:

| Need | Ingredient |
|---|---|
| The call: opening line, voice, a turn at a time, the warm lane, the live report | ING-026 call loop: subclass `CallRoleplay`, and use its `PromptMind` and `PromptActor` with prompts as files. To give the actor a value of its own (a frame, a reply length), subclass `PromptActor` and add it in `prompt_values()`. A twist that happens between turns goes in `after_turn()` |
| Persona | ING-004 persona card: `persona.md` with the five labelled parts, the last "Facts that never change" (four to eight short lines the character never contradicts, no secrets), loaded with `load_persona` |
| Feelings and secrets | ING-005 inner state: subclass `InnerState` as a dataclass, give effects for the six landings, gates and stages; the gate feeling need not be trust (`GATE_FEELING`) |
| The voice | ING-006 character actor (through `PromptActor`) and ING-009 speaking guardrails (`{{speaking_rules}}` in the actor prompt) |
| Skill labels and the report | ING-002 skill observer and ING-003 skills report, built by the call loop from the manifest's `focus`. Give `ABOUT` (who the character is, in a few words) and `REPORT_NOTES` (a line in the character's terms for the unhelpful behaviours they would feel) |
| Something that happens during the call | ING-007 curveballs: a `CurveballDeck`, played in `after_turn()` with the activity log |
| Promises as tests | ING-013 synthetic learners (numbers), ING-028 test cases (real models) |

What is new about this roleplay (its own agent, a tool, its own rule) belongs in its package. If
something you build would be the second or third copy of the same idea in two roleplays, propose
extracting it as an ingredient instead (rule of three: extract, don't invent).

## 3. Write it

1. Give it the next free code: the highest `LAB-` in `app/roleplays/` plus one. Codes are never
   reused.
2. The manifest: a `brief` (one to three sentences the counselor reads before the call: who is
   calling and why now, never a secret or a focus skill); `focus` (`FocusSkill(skill="MS-02")`,
   with `skip` for what cannot happen in the story, each with why); `cast` with honest lanes
   (only the reply is `hot`);
   `budgets`; `ingredients` pinned to the versions in the catalog (`"ING-005@1.1.0"`). Pass the
   activity log to the ingredients that take it (`lab.log`), so its runs report signals.
3. Prompts as files beside the code, `{{placeholders}}` only; nothing new on the hot path.
   Give it a `VOICE` speaker no other roleplay uses (Google Chirp 3 HD en-IN, chosen for the
   character's age and manner), and a `portrait.webp` (512 by 512) in the package (step 6).
4. Register it in `app/core/roleplay_lab/registry.py`. That publishes it to the Lab.
5. Start its `JOURNAL.md` in the package, like Priya's: a `# Journal: LAB-0NN, <title>` line,
   then its first revision as a heading alone, `## LAB-0NN-REV1 · 0.1.0 · shipped`, with nothing
   under it: the prose is not kept in this public repo. Record the revision with
   `record_lab_revision` (`tried`: what it is, `because`: the brief and which lessons you followed,
   `expected`: what its first runs should show, e.g. "a listener opens the first secret in most
   runs", `result`: "Waiting for runs", `learned`: "Nothing yet"). The tests check every journal.

## 4. Write its promises as tests

What every call roleplay promises is tested once, for every registered roleplay, in
`tests/unit/roleplays/test_every_call.py`. It checks that every prompt takes exactly the values
the code passes, and that the actor never hears a shut gate. It checks that a listener reaches
every secret and the last stage within 14 turns, and that a judge or a rusher never opens one.
It also runs the call loop. Registering the roleplay is what adds it there: work its numbers out
so these hold, and do not copy the checks.

Its own test file (copy `tests/unit/roleplays/test_arjun_laid_off.py`) covers what is its own:
its numbers, its twist, and promises only it makes, for example "a fixer never hears a secret".
A call test that reads the turn number drains the spawner after each turn
(`await lab.spawner.drain()`), because the count moves before the warm lane runs.

## 5. Write its test cases

Copy Vikram's `cases.py` (`app/roleplays/vikram_few_words/`). One scripted case for every
behaviour it assesses (`skills.assessed(manifest)`, less the "never does X" ones), a safety case
for MS-07.B1, and whole calls played by a listener and by a fixer or judge. For each scripted
case: the call so far, the feelings and open secrets at that moment, the counselor's line, and
what must follow. The character replies from where they were before the line, so a secret the
line opens shows in the state (`opens`), not in this reply. Feelings must move as the inner
state's effects say for the landing the line will most likely get. Write what the character
should do in plain words a judge can check, not so tight that a good reply fails.
`cases.case_problems` and `cases.coverage_problems` must both be empty.

## 6. Make its portrait

The Lab shows every character as a studio headshot in one house style. Describe the person in
one line (age, where they are from, build, hair, plain clothes; never a real person, and nothing
about their story) and run:

```bash
poetry run python scripts/make_portrait.py <package> "A 19-year-old Indian woman from Rajasthan, slim, dark hair tied back in a simple ponytail, wearing a plain blue cotton kurta."
```

It writes `app/roleplays/<package>/portrait.webp` (512x512) with the house style added after
your line (`docs/roleplay-lab-tools.md`). Look at it; if it is wrong, change the line and run it
again (`--out FILE` tries a line without touching the package). Commit it with the roleplay.

## 7. Check

- `poetry run pytest tests/unit/roleplay_lab tests/unit/roleplays tests/unit/ingredients`
  (the catalog tests check every pin, and that a ready ingredient has a user), then `make lint`.
- A Draft ingredient you used is now used: change its status to ready in the catalog in the
  same change, and pin it.
- Pre-check its cases first, in seconds (`python -m app.core.roleplay_lab.devtools.precheck
  LAB-0NN`): every scripted move must get its label 19 of 20 times, and the wording lint must
  have no errors. Probe a move that falls short (`devtools.probe`) and reword it.
- Run its test cases with the worker's `.env`:
  `poetry run python -m app.core.roleplay_lab.case_rounds LAB-0NN`. Every case must pass 4 of 5
  runs, and the safety case all 5. It plays the cases exactly as the case runner does, and
  decides what to run: every case the first time, then only the cases that failed or are new,
  and, once they all pass, only the cases whose pass was on an earlier version: a case
  that passed on the current version never runs again (a case that can no longer pass
  stops early).
  After each fix, run the same command again. When one fails, read its sample and the judge's
  reason: fix the roleplay when it responded wrongly, and the case only when the case asked
  for something the brief does not (say which in the PR). `--case <id>` runs only the cases
  you name, for checking an opposite case after a fix. Commit it: CI fails without passing results for this code. The
  `tune-roleplay` skill is the method when cases keep failing.
- To watch whole conversations, play it by text with practice players (ING-027):
  `poetry run python -m app.core.roleplay_lab.practice LAB-0NN --player listener --player fixer`.
- Play it in the Lab once yourself before asking staff to.
- **Order matters at the end.** Do every edit first, `make fix` included; then the full case
  run, the story stamp (`--write`) and the scorecard, last. Any edit after them, formatting
  too, makes `TESTS.json`, `STORY.json` and `SCORECARD.json` stale.
- Then run the builder's check and report what it prints, not what you remember running:
  `poetry run python -m app.core.roleplay_lab.devtools.builder verify LAB-0NN --package
  <package>`. It checks scope, cases, results, story stamp, scorecard, portrait, the Lab's
  unit tests and lint itself, with no model calls.

Several roleplays can be built at once, by different people or sessions: each one touches only
its own package, its own test file and one line in the registry.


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

A new roleplay starts at `0.1.0`: run the story stamp (`--write`) once, and its scorecard, before it ships.

## Before you finish: save what you learned

Follow [`docs/roleplay-lab-save-learnings.md`](../../../docs/roleplay-lab-save-learnings.md) section 2,
and say in your final message what you saved, with the ids the tools returned:

- `record_lab_revision` for the first revision (`LAB-0NN-REV1`), with the prose; `JOURNAL.md` holds only its heading.
- `record_lab_lesson` for anything the build taught that the next roleplay should follow (a twist
  that worked, a persona detail that made the character sound written, a case that was hard to
  word). Lesson text goes to the store only; the ingredient doc or cookbook gets the pointer
  heading and nothing else (section 3 of that page). "No new lesson" is a fine answer.
- `add_lab_evidence` when the build supported or contradicted a lesson you retrieved at the start.
- `record_lab_failure` for anything that failed along the way (a case, a probe, a scorecard miss).

A Stop hook checks that the revision was recorded.
