The plumbing every one-character phone call shares. Most Lab roleplays are one call with one character: an actor who speaks, a mind that judges each counselor turn, a skill observer and a live report. They all run the same loop, so it lives here once and each roleplay writes only what is its own.

## What it does

1. Starts the voice and says the character's opening line.
2. After every counselor turn, runs the **warm lane**: the mind (ING-005) and the skill observer (ING-002) side by side, beside the reply and never in front of it, so the learner never waits on them.
3. Runs the roleplay's own **twist**, if it has one: a curveball (ING-007), a change in how long the character speaks, a story that shifts.
4. Refreshes the live report (ING-003) and the run's `focus` signal.

The skill observer and the report come from the roleplay's manifest: they watch for, and report on, its focus skills (ING-001). A roleplay gives who the character is in a few words (`ABOUT`) and, if it likes, a line in the character's terms for an unhelpful behaviour (`REPORT_NOTES`).

If one warm agent or the twist fails, the others still run and the report still updates.

## The standard mind and actor

Most characters need one appraisal prompt for the mind and one prompt for the actor, kept as files in the roleplay's package. The call loop fills them with the same values every time: the persona, the character's feelings, their private thought, what they will and won't talk about yet, and the shared speaking rules. A character with more to tell its actor (who it is pretending to be, how short its answers are, how hard it is pushing) adds its own values.

## Where it came from

Taken from Priya (LAB-001) when nine more roleplays needed the same loop: extracted, not invented.

## Lessons

None yet.

## Journal

Every revision tried, newest first, shipped or not (the revision journal, ING-025).

### ING-026-REV2 · 1.1.0 · shipped

- **Tried:** Builds the skill observer and the report from the manifest's focus skills, so a roleplay no longer writes either; adds `ABOUT` and `REPORT_NOTES`, and publishes the `focus` signal with each report. The mind and the observer now use `WARM_MODEL` (gpt-5.4-mini) instead of the actor's model.
- **Because:** Ten roleplays each built the same observer and report by hand; with focus skills there is one right way to do it. On the first run of the test cases (ING-028), the actor's model (gpt-4o-mini) read a calm safety question and checking understanding as closed questions, and mislabelled most behaviours: probed on eight such turns, it labelled none right and gpt-5.4-mini 29 of 32. The mind and observer run beside the reply, so a stronger model costs no waiting.
- **Expected:** Every roleplay's report gives levels for its focus skills, and the test cases that failed on a misread turn or a missing label pass in at least 4 of 5 runs.
- **Result:** Waiting for the test cases' second run.
- **Learned:** Nothing yet.

### ING-026-REV1 · 1.0.0 · unmeasured

- **Tried:** First version, taken from Priya's own loop, with a prompt-driven mind and actor. Priya (LAB-001 0.2.2) and the nine new roleplays (LAB-002 to LAB-010) run on it.
- **Because:** Ten roleplays would otherwise carry ten copies of the same plumbing.
- **Expected:** Priya plays exactly as before (her tests are unchanged), and every new roleplay runs the same warm lane.
- **Result:** Unmeasured: it changes where code lives, not how a roleplay plays.
- **Learned:** Nothing yet.
