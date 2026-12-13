The character's voice: the agent that writes each reply and streams it to speech. It is the only agent the person training waits on, so it runs on the **hot lane** and does as little as possible.

## How it works

- Each reply is written from a system prompt the roleplay builds (persona, current inner state, speaking guardrails) and the conversation so far, trimmed to the most recent turns.
- It never waits for the warm lane. A reply reflects how the call felt up to the previous turn; the mind catches up in the background.
- If the model fails or says nothing, the character says a fallback line ("Sorry… I lost my train of thought"), so there is never silence on the line. If a reply is cut off midway, what was said is kept.

## When to use it

For every character who speaks. A roleplay gives the character's name, fallback line and system prompt.

## Lessons

None yet.

## Journal

Every revision tried, newest first, shipped or not (the revision journal, ING-025).

### ING-006-REV2 · 1.1.0 · shipped

- **Tried:** Given the activity log, records every fallback line under ING-006, so replies that keep failing show up in a run's signals.
- **Because:** So every run can be measured, and versions and roleplays compared (run signals, ING-023).
- **Expected:** Every new run's log carries it; how roleplays play does not change.
- **Result:** Waiting for runs: check that LAB-001 0.2.1's runs carry it (lab_roleplay_stats), and that its turns and endings match 0.2.0's (lab_compare_versions).
- **Learned:** Nothing yet.

### ING-006-REV1 · 1.0.0 · unmeasured

- **Tried:** First version, taken from Priya (LAB-001).
- **Because:** Priya needed it, and the next roleplays will need the same thing.
- **Expected:** Priya plays as she did before it was shared.
- **Result:** Unmeasured: shipped before runs carried signals.
- **Learned:** Nothing yet.
