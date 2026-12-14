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

### ING-016-REV4 · 1.3.0 · unmeasured

- **Tried:** Plays a changed roleplay by text with practice players (ING-027) before shipping it, and reads practice runs (`players: "practice"`) when people's runs are few, kept apart from people's.
- **Because:** A change could only be tried on the synthetic learners' numbers or on staff's time; a practice run shows it in a conversation in a minute.
- **Expected:** Fewer shipped revisions reverted for a mechanical mistake a practice run would have shown.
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
