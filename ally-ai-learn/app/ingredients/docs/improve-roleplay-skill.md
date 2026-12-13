The steps Claude Code follows to make one roleplay better from what happened when people played it. Staff say a code or a run reference ("improve LAB-001"). Claude Code starts from the numbers, then reads the runs that stand out and the feedback, changes the roleplay's code, bumps its version and runs its tests.

## What it does

1. Reads the roleplay's changelog, and checks whether the last change did what its entry expected (`lab_roleplay_stats`, version against version).
2. Looks at the numbers for the latest version: how runs end, how far the character gets, what counselors do, how fast replies are.
3. Finds the runs that stand out (`find_lab_runs`), and reads them with their feedback and comments.
4. Changes the roleplay, bumps its version and writes a changelog entry: what changed, why (the runs and numbers), and what to watch.

## Rules it follows

- A fix that would help other roleplays goes into the ingredient (see the improve-ingredients skill, ING-024).
- Every change bumps the roleplay's version, so feedback and numbers are always read against the version they came from.
- It never claims an improvement from a version with fewer than 10 runs.
- It never sees who played or who left feedback; it reads what was said.

## Changes

- **1.1.0** — Starts from the numbers: how each version does, the runs that stand out, then feedback. Checks the last change against what its changelog entry expected, and writes a new entry.
- **1.0.0** — First version: feedback and comments first, then the runs they point to.
