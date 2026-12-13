---
name: create-roleplay
description: Build a new Roleplay Lab roleplay (the next LAB code) from the shared ingredients in app/ingredients/. Use when someone asks for a new Lab roleplay, character or scenario written as code, or to turn a brief into a roleplay staff can play in the admin Roleplay Lab. Not for improving an existing roleplay from feedback; that is the roleplay-lab skill.
---

# Building a Roleplay Lab roleplay

A roleplay is a recipe: a package under `app/roleplays/` with its own agents, prompts and rules,
built from shared **ingredients** (`app/ingredients/`, listed with codes in
`app/ingredients/catalog.py`; staff read the same list in the admin Roleplay Lab, **Ingredients**).
Read `docs/roleplay-lab.md` first, then Priya (`app/roleplays/priya_exam_anxiety/`, LAB-001): she
is the worked example of every ready ingredient. Then read the lessons: the cookbook's
(`app/ingredients/docs/cookbook.md`, ING-017), and the **Lessons** of every ingredient you pick
(the end of its doc in `app/ingredients/docs/`). They are what worked, and what didn't, in the
roleplays before this one, each citing the revisions that taught it (the revision journal,
ING-025). Priya's `JOURNAL.md` shows what was tried on her.

This skill is a draft (ING-015) until it has built the second roleplay. When a step here was wrong
or missing, fix the step in the same change.

## 1. Agree the brief

Before writing code, write down with the person asking, in a few lines each:

- **Who** the character is, and why they are calling now.
- **What it trains**: two to five skills, every one from the skills vocabulary (ING-001,
  `app/ingredients/skills.py`). If a skill is missing, add it there first, with a definition the
  training team would sign.
- **What they keep back**: one to three things that open only when the counselor earns it.
- **Risk**: the character's rung on the risk ladder (ING-010). Anything above "not at risk" needs
  the clinical team's review first; the code refuses an unreviewed rung. Do not work around that.
- **Language**: which languages it speaks. A language pack (ING-012) must be reviewed by a native
  speaker before use.

## 2. Pick ingredients, don't copy them

For every part, use the ingredient if there is one; copy nothing from Priya that an ingredient
already provides:

| Need | Ingredient |
|---|---|
| Persona | ING-004 persona card: `persona.md` with the four labelled parts, loaded with `load_persona` |
| Feelings and secrets | ING-005 inner state: subclass `InnerState` as a dataclass, give effects for the six landings, gates and stages; subclass `MindAgent` for the appraisal prompt |
| The voice | ING-006 character actor (subclass `CharacterActor`) and ING-009 speaking guardrails (`{{speaking_rules}}` in the actor prompt) |
| Skill labels | ING-002 skill observer, with the behaviours worth watching in this story |
| The report | ING-003 skills report: pick and order the standard rules, reword them for the character |
| Promises as tests | ING-013 synthetic learners |

What is new about this roleplay (its own agent, a tool, its own rule) belongs in its package. If
something you build would be the second or third copy of the same idea in two roleplays, propose
extracting it as an ingredient instead (rule of three: extract, don't invent).

## 3. Write it

1. Give it the next free code: the highest `LAB-` in `app/roleplays/` plus one. Codes are never
   reused.
2. The manifest: `trains` from the vocabulary; `cast` with honest lanes (only the reply is `hot`);
   `budgets`; `ingredients` pinned to the versions in the catalog (`"ING-005@1.1.0"`). Pass the
   activity log to the ingredients that take it (`lab.log`), so its runs report signals.
3. Prompts as files beside the code, `{{placeholders}}` only; nothing new on the hot path.
4. Register it in `app/core/roleplay_lab/registry.py`. That publishes it to the Lab.
5. Start its `JOURNAL.md` in the package, like Priya's: a `# Journal: LAB-0NN, <title>` line,
   then its first revision, `## LAB-0NN-REV1 · 0.1.0 · shipped`, with **Tried** (what it is),
   **Because** (the brief), **Expected** (what its first runs should show, e.g. "a listener opens
   the first secret in most runs"), **Result** ("Waiting for runs") and **Learned** ("Nothing
   yet"). Say in **Because** which lessons you followed. The tests check every journal.

## 4. Write its promises as tests

Copy the shape of `tests/unit/roleplays/test_priya_exam_anxiety.py`: every prompt takes exactly
the values the code passes; the inner state's rules; the actor never hears a shut gate; and the
character's promises replayed with synthetic learners, for example "a listener reaches the last
secret within N turns", "a fixer never hears a secret".

## 5. Check

- `poetry run pytest tests/unit/roleplay_lab tests/unit/roleplays tests/unit/ingredients`
  (the catalog tests check every pin, and that a ready ingredient has a user), then `make lint`.
- A Draft ingredient you used is now used: change its status to ready in the catalog in the
  same change, and pin it.
- Play it in the Lab once before asking staff to.
