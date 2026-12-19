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

### ING-002-L1

### ING-002-L2

## Journal

Every revision tried, newest first, shipped or not (the revision journal, ING-025).

### ING-002-REV7 · 2.4.0 · shipped

### ING-002-REV6 · 2.3.0 · shipped

### ING-002-REV5 · 2.2.0 · shipped

### ING-002-REV4 · 2.1.0 · shipped

### ING-002-REV3 · 2.0.0 · mixed

### ING-002-REV2 · 1.1.0 · shipped

### ING-002-REV1 · 1.0.0 · unmeasured
