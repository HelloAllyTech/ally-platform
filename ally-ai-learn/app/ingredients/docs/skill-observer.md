An agent that watches the counselor, not the story. After each counselor turn it asks a model which behaviours from the skills vocabulary (ING-001) that turn clearly shows, and logs each with the counselor's own words as evidence, for example: *Reflection: "you sound worn out"*.

## How it works

- It runs on the **warm lane**: after the counselor's turn, beside the character's reply, never in front of it. The person training never waits for it.
- It never changes how the character feels or what they say.
- It counts each behaviour at most once per turn, whatever the model repeats, so the tally is honest.
- If the model fails, the turn is logged as missed and still counted as observed.

## When to use it

In any roleplay with a skills report. A roleplay chooses which behaviours to watch for (by default, all of them) and says who the counselor is talking to in a few words. The prompt and the labels come from here, so every roleplay labels alike.

## How to change it

The prompt is a file beside the code (`app/ingredients/prompts/observer.md`). A change to it changes every roleplay's labels: bump the version and replay the roleplays that pin it.

## Lessons

None yet.

## Journal

Every revision tried, newest first, shipped or not (the revision journal, ING-025).

### ING-002-REV2 · 1.1.0 · shipped

- **Tried:** Tags its activity with ING-002 and reports the `behaviours` signal after every turn: each behaviour's count, the turns it read and the turns it could not read.
- **Because:** So every run can be measured, and versions and roleplays compared (run signals, ING-023).
- **Expected:** Every new run's log carries it; how roleplays play does not change.
- **Result:** Waiting for runs: check that LAB-001 0.2.1's runs carry it (lab_roleplay_stats), and that its turns and endings match 0.2.0's (lab_compare_versions).
- **Learned:** Nothing yet.

### ING-002-REV1 · 1.0.0 · unmeasured

- **Tried:** First version, taken from Priya (LAB-001).
- **Because:** Priya needed it, and the next roleplays will need the same thing.
- **Expected:** Priya plays as she did before it was shared.
- **Result:** Unmeasured: shipped before runs carried signals.
- **Learned:** Nothing yet.
