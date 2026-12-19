The steps Claude Code follows to improve the shared layer from every roleplay's runs at once. The improve-roleplay skill (ING-016) makes one roleplay better. This one looks across all of them: what keeps going wrong in more than one roleplay is an ingredient's problem, and what keeps working is a lesson for the cookbook (ING-017).

## What it does

1. Reads the journals and Lessons of the ingredients involved, and the cookbook (ING-017), so nothing already tried is tried again without a new reason (the revision journal, ING-025). It settles shipped ingredient revisions: `lab_compare_versions` compares two pins inside each roleplay that ran both.
2. Reads `lab_overview`: every roleplay's latest version, and every ingredient across the roleplays that pin it.
3. Picks what looks wrong in two or more roleplays, such as fallback replies, turns the observer could not read, or characters who rarely open up. It reads `lab_ingredient_stats`, then whole conversations from several roleplays (`read_lab_conversations`), and the feedback on them.
4. Decides where the fix belongs:
   - in the ingredient, when every roleplay using it would gain;
   - in one roleplay, when only that roleplay's design is off;
   - in the ingredient's Lessons or the cookbook, when it is a lesson to follow rather than code to change.
5. To fix an ingredient, it changes the code and bumps the ingredient's version (patch for a fix, minor for something added, major only when every roleplay using it must change). It writes a journal entry in the doc, runs every roleplay that pins it with the synthetic learners (ING-013), and moves their pins. Each of those roleplays gets a version bump and a journal entry.
6. It extracts a new ingredient only when two or three roleplays already do the same thing in their own code.

## Rules it follows

- It never claims an improvement from a version with fewer than 10 runs.
- Every attempt gets a journal entry, including one given up before it shipped.
- It prefers a minor version to a major one: a major bump makes every roleplay that uses the ingredient change.
- Clinical wording, risk and languages wait for their named reviewer.
- It never sees who played or who wrote feedback.

## Lessons

None yet.


## Journal

Every revision tried, newest first, shipped or not (the revision journal, ING-025).

### ING-024-REV4 · 1.3.0 · unmeasured

### ING-024-REV3 · 1.2.0 · unmeasured

### ING-024-REV2 · 1.1.0 · unmeasured

### ING-024-REV1 · 1.0.0 · unmeasured
