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

### ING-016-REV5 · 1.4.0 · unmeasured

### ING-016-REV4 · 1.3.0 · unmeasured

### ING-016-REV3 · 1.2.0 · unmeasured

### ING-016-REV2 · 1.1.0 · unmeasured

### ING-016-REV1 · 1.0.0 · unmeasured
