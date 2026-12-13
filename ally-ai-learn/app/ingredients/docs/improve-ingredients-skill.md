The steps Claude Code follows to improve the shared layer from every roleplay's runs at once. The improve-roleplay skill (ING-016) makes one roleplay better. This one looks across all of them: what keeps going wrong in more than one roleplay is an ingredient's problem, and what keeps working is a lesson for the cookbook (ING-017).

## What it does

1. Reads `lab_overview`: every roleplay's latest version, and every ingredient across the roleplays that pin it.
2. Picks what looks wrong in two or more roleplays, such as fallback replies, turns the observer could not read, or characters who rarely open up. It reads `lab_ingredient_stats`, then a few runs from `find_lab_runs`, and the feedback on them.
3. Decides where the fix belongs:
   - in the ingredient, when every roleplay using it would gain;
   - in one roleplay, when only that roleplay's design is off;
   - in the cookbook, when it is a pattern to follow rather than code to change.
4. To fix an ingredient, it changes the code and bumps the ingredient's version (patch for a fix, minor for something added, major only when every roleplay using it must change). It adds a line to the doc's Changes section, runs every roleplay that pins it with the synthetic learners (ING-013), and moves their pins. Each of those roleplays gets a version bump and a changelog entry.
5. It extracts a new ingredient only when two or three roleplays already do the same thing in their own code.

## Rules it follows

- It never claims an improvement from a version with fewer than 10 runs.
- It prefers a minor version to a major one: a major bump makes every roleplay that uses the ingredient change.
- Clinical wording, risk and languages wait for their named reviewer.
- It never sees who played or who wrote feedback.

## Changes

- **1.0.0** — First version.
