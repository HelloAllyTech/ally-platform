The steps Claude Code follows to make one roleplay better from what happened when people played it. Staff say a code or a run reference ("improve LAB-001"). Claude Code starts from the roleplay's journal of what was already tried, then the numbers, then whole conversations and the feedback on them. It changes the roleplay's code, bumps its version, runs its tests and records the attempt.

## What it does

1. Reads the roleplay's journal (`JOURNAL.md`), the Lessons of the ingredients it uses, and the cookbook (ING-017). See the revision journal, ING-025.
2. Settles every `shipped` revision whose version now has 10 runs or more. It compares that version with the one before (`lab_compare_versions`), then writes the Result and what it Learned, and marks the revision kept, mixed or reverted.
3. Looks at the numbers for the latest version: how runs end, how far the character gets, what counselors do, how fast replies are.
4. Finds the runs that stand out (`find_lab_runs`) and reads them whole, every line, with comments and feedback (`read_lab_conversations`).
5. Changes the roleplay, bumps its version and writes a journal entry: what it tried, why (the runs and numbers), and what should move and by how much. An idea it tries and gives up also gets an entry, as `abandoned`.
6. Plays the changed roleplay by text with practice players (ING-027) before shipping it, to check the change does what it meant. Practice runs are a check, never the Result: only people's runs settle a revision.
7. Turns what a settled revision taught into a lesson: in the Lessons of the ingredient it concerns, or in the cookbook once a second roleplay shows it too.

## Rules it follows

- It never repeats a revision that was reverted or abandoned unless it has a new reason, and it says what that reason is.
- A fix that would help other roleplays goes into the ingredient (see the improve-ingredients skill, ING-024).
- Every change bumps the roleplay's version, so feedback and numbers are always read against the version they came from.
- It never claims an improvement from a version with fewer than 10 runs.
- It never sees who played or who left feedback; it reads what was said.
- It reads people's runs unless it asks for practice runs, and never treats practice runs as evidence of how people play.

## Lessons

None yet.

## Journal

Every revision tried, newest first, shipped or not (the revision journal, ING-025).

### ING-016-REV6 · 1.5.0 · unmeasured

- **Tried:** The rule for patch versus minor versions: any story change (persona, prompts, mind, cases, who the character is) is a new minor version that needs a new staff sign-off, stamped with `python -m app.core.roleplay_lab.story`; a patch leaves the story as it was. Before a roleplay can reach counselors, its standard checks and release scorecard must pass too (ING-036, ING-037).
- **Because:** Staff sign off each story version before counselors play it, and a patch keeps the sign-off, so a story change must never pass as a patch.
- **Expected:** Story changes come with minor bumps; the story-stamp test never has to catch one.
- **Result:** Unmeasured: it changes how Claude Code works, not how a roleplay plays.
- **Learned:** Nothing yet.

### ING-016-REV5 · 1.4.0 · unmeasured

- **Tried:** A first step retrieves the roleplay's revisions, lessons, failures, unclassified feedback and golden lines from the wisdom store (ING-033); a side-by-side variant (ING-034) is evidence before shipping; revisions are recorded in the store too.
- **Because:** The journal's prose, the failures and staff ratings now live in the private store, and a revision could only be judged after people played it.
- **Expected:** Revisions arrive with a variant as evidence and with the failures they address cited.
- **Result:** Unmeasured: a way of working, judged by the revisions it produces.
- **Learned:** Nothing yet.

### ING-016-REV4 · 1.3.0 · unmeasured

- **Tried:** Before fixing what feedback or a run shows, turns the moment into a test case (ING-028) when a case could catch it, then runs every case and ships only when they pass, committing the results.
- **Because:** A fix proved by a case stays fixed; a change that breaks another promise is caught before staff play it.
- **Expected:** Fewer shipped revisions reverted for a mistake a case would have shown, and no problem fixed twice.
- **Result:** Unmeasured: a way of working, judged by the revisions it produces, not by run numbers.
- **Learned:** Nothing yet.

### ING-016-REV3 · 1.2.0 · unmeasured

- **Tried:** Starts from the roleplay's journal: settles earlier revisions with lab_compare_versions, reads whole conversations (read_lab_conversations) before deciding, records every revision it tries, shipped or not, and turns what it learned into lessons.
- **Because:** So Claude Code learns from what it already tried, and never repeats a change that failed without a new reason.
- **Expected:** Every change starts from the journal and ends with an entry; no shipped revision stays unsettled once its version has enough runs.
- **Result:** Unmeasured: a way of working, judged by the revisions it produces, not by run numbers.
- **Learned:** Nothing yet.

### ING-016-REV2 · 1.1.0 · unmeasured

- **Tried:** Starts from the numbers: how each version does, the runs that stand out, then feedback. Checks the last change against what its changelog entry expected, and writes a new entry.
- **Because:** One run is an anecdote: numbers across many runs show where to look.
- **Expected:** Each change says what should move, and the next one checks it.
- **Result:** Unmeasured: a way of working, judged by the revisions it produces, not by run numbers.
- **Learned:** Nothing yet.

### ING-016-REV1 · 1.0.0 · unmeasured

- **Tried:** First version: feedback and comments first, then the runs they point to.
- **Because:** Staff leave feedback and comments on runs, and Claude Code needed a way to act on them.
- **Expected:** Each change cites the runs and feedback behind it.
- **Result:** Unmeasured: a way of working, judged by the revisions it produces, not by run numbers.
- **Learned:** Nothing yet.
