An agent that watches the counselor, not the story. After each counselor turn it asks a model which behaviours of the roleplay's focus skills (micro skills, ING-001) that turn clearly shows, helpful and unhelpful alike, and logs each with the counselor's own words as evidence, for example: *Corrects the person or blames them: "you should have read the policy"*.

## How it works

- It runs on the **warm lane**: after the counselor's turn, beside the character's reply, never in front of it. The person training never waits for it.
- It never changes how the character feels or what they say.
- It watches only for the behaviours the roleplay assesses (`skills.observed`): those of its focus skills that a transcript can show, its own behaviours, and always the safety question (MS-07.B1). "Never does X" behaviours are not labelled turn by turn; the report counts them.
- It counts each behaviour at most once per turn, whatever the model repeats, so the tally is honest. It keeps the counselor's words the first time each behaviour was seen, and what the latest turn showed (test cases read it).
- If the model fails, the turn is logged as missed and still counted as observed.

## When to use it

Every call roleplay gets it from the call loop (ING-026), built from its manifest. A roleplay says who the counselor is talking to in a few words (`ABOUT`).

## How to change it

The prompt is a file beside the code (`app/ingredients/prompts/observer.md`). A change to it changes every roleplay's labels: bump the version and rerun the cases of every roleplay that pins it.

## Lessons

None yet.

## Journal

Every revision tried, newest first, shipped or not (the revision journal, ING-025).

### ING-002-REV3 · 2.0.0 · unmeasured

- **Tried:** Labels the behaviours of the roleplay's focus skills by id (`MS-02.U3`), helpful and unhelpful, plus the safety question, instead of the old vocabulary's behaviours. Keeps the counselor's first words for each, and the latest turn's labels.
- **Because:** Reports now give a level per focus skill (ING-003), and test cases (ING-028) check that each behaviour is labelled when it happens.
- **Expected:** Every scripted case's own behaviour is labelled in at least 4 of 5 runs.
- **Result:** Unmeasured until the cases run.
- **Learned:** Nothing yet.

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
