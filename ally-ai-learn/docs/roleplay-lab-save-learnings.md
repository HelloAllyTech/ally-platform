# Saving what you learn to the Lab's wisdom store

Every Lab session that changes a roleplay or an ingredient must leave the Lab smarter than it
found it. Claude Code is the one who learns something, so Claude Code is the one who writes it
down, in the Lab's private wisdom store (ING-033, `docs/roleplay-lab-wisdom.md`), where the next
session retrieves it with `find_lab_lessons`, `find_lab_failures` and `list_lab_revisions`.

The four skills (`create-roleplay`, `roleplay-lab`, `tune-roleplay`, `improve-ingredients`) all
follow this page. A Stop hook (`scripts/hooks/lab-wisdom-stop.sh`) checks it.

**Exception: a benchmark build.** A roleplay in a package named `bench_*` is built by the
`builder-benchmark` skill, is never released, and must leave nothing in the store. For one, skip
this whole page: no write-key check, no records, and the Stop hook ignores it.

## 0. Start with the briefing

Before you design or change anything, call `get_lab_briefing` (any Lab key; give the roleplay code,
ingredients, skills, feelings, failure kinds and key words from the brief). It returns a short ranked
pack of the lessons that best match your task, with their confidence, re-check flags and measured
impact, and a briefing id (`BRF-n`). Read the pack and apply it, citing lesson ids where you do. Lessons
measured to hurt are already left out. Keep the id: you pass it to `record_briefing_outcome` at the end
(section 2). A benchmark build reads its briefing too (that is the Lab) but records no outcome.

## 1. Before you change anything: check you can write

The store's write tools exist only for a key made with **Lab write** ticked. A key without it is
not even offered them, so without this check a session carries on and teaches the Lab nothing.

Before the first edit under `app/roleplays/` or `app/ingredients/`, confirm `record_lab_revision`
is among your tools (search for it with ToolSearch; it may be listed as
`mcp__ally-cloud__record_lab_revision` or `mcp__ally__record_lab_revision`).

If it is not there, **stop and tell the user**, in these words or close to them:

> I can't record what I learn: this session's Ally MCP key has no **Lab write**. Make a key in the
> admin dashboard (profile menu → Connect Claude Code) with the Roleplay Lab and **Lab write**
> ticked, set `ALLY_MCP_KEY` (cloud) or run the **This computer** command (laptop), then ask me again.

Do not start the change, and do not queue the learnings in a local file. Reading and analysing
(no edits) needs only the read tools and is fine without write.

## 2. Before you finish: save what you learned

Do these in order, then say in your final message what you saved, with the ids the tools returned.

| What happened | Save it with | Notes |
|---|---|---|
| The build was scored (cases passed of cases total, failures included) | `record_briefing_outcome` | With the `BRF-n` from section 0, `passed` and `total` counted honestly. This is how each lesson in the pack is measured; never round up |
| You made any change, shipped, tried or given up | `record_lab_revision` | One per revision, with the same id as its `JOURNAL.md` heading (`LAB-002-REV7`, `ING-005-REV3`). Give `tried`, `because`, `expected`, `result`, `learned` and the evidence you used. An abandoned revision is recorded too |
| You settled an earlier revision with `lab_compare_versions` | `record_lab_revision` (update its Result and Learned) | Numbers from the tool's output, never estimated |
| The change taught you something to follow next time | `record_lab_lesson` | See "Lessons" below |
| A run, a case or a variant showed something went wrong | `record_lab_failure` | Use the shared taxonomy (`invented_detail`, `too_polished`, …). Classify every item in `lab_failure_inbox` you acted on |
| A later run supports or contradicts an existing lesson | `add_lab_evidence` | `supports: false` for counter-evidence. Say which run or revision |

If nothing generalises, say so: "no new lesson" is a fine answer; an invented one is not. A
lesson needs evidence (a revision, a run, a case), never a hunch.

## 3. Lessons: the store only

A lesson's text lives **only in the store**. This repository is public, and a lesson's prose is
what the Lab knows that nobody else does (`CLAUDE.md`: never write lessons' prose into this repo).

1. Write the lesson with `record_lab_lesson`: **Do**, **Because**, **From** (the revisions and runs),
   **Seen in** (roleplays and versions), plus the ingredient, skill and feeling tags and, for a
   cookbook lesson, the ingredients it concerns (seen in two roleplays).
2. Note the id the tool returns (`ING-005-L7`).
3. In the ingredient doc's `## Lessons` (or the cookbook's), add **only the pointer**: a `###`
   heading that is the id and nothing under it:

   ```
   ### ING-005-L7
   ```

4. In the revision's **Learned**, name the lesson id.

The same goes for revisions: the repo's journal holds each revision's heading alone (id, version
and status, which CI checks), and all its prose is in the store. Settling a revision changes the
status in the heading and calls `record_lab_revision` again with the `result` and `learned`. The
repo's journals and lessons were moved into the store in this way, and a test fails if any prose
comes back into them.

## 4. The Stop hook

`scripts/hooks/lab-wisdom-stop.sh` runs when Claude Code is about to finish. It reads the session
transcript. If this session edited files under `ally-ai-learn/app/roleplays/` or
`ally-ai-learn/app/ingredients/` and never called `record_lab_revision` (or, when only ingredient
docs changed, `record_lab_lesson`), it blocks once and tells Claude what to save. It blocks only
once per stop so a session can still end if the store is unreachable; say so to the user then.

Turn it off for a session with `ALLY_LAB_WISDOM_HOOK=off`.
