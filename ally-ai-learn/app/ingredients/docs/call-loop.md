The plumbing every one-character phone call shares. Most Lab roleplays are one call with one character: an actor who speaks, a mind that judges each counselor turn, a skill observer and a live report. They all run the same loop, so it lives here once and each roleplay writes only what is its own.

## What it does

1. Starts the voice and says the character's opening line.
2. After every counselor turn, runs the **warm lane**: the mind (ING-005) and the skill observer (ING-002) side by side, beside the reply and never in front of it, so the learner never waits on them.
3. Runs the roleplay's own **twist**, if it has one: a curveball (ING-007), a change in how long the character speaks, a story that shifts.
4. Refreshes the live report (ING-003) and the run's `focus` signal.
5. Gives the live coach (ING-029) the observer's labels; it may add a short note for the counselor.

The warm lane takes counselor turns one at a time, in order, so a quick second turn (the counselor talking over the character) never overtakes the first.

While the call is paused, a counselor turn is kept in the transcript but reaches none of these. The loop also gives the actor its holding lines (`FALLBACK_LINES`) and counts the character's asks to repeat (ING-009).

The skill observer and the report come from the roleplay's manifest: they watch for, and report on, its focus skills (ING-001). A roleplay gives who the character is in a few words (`ABOUT`) and, if it likes, a line in the character's terms for an unhelpful behaviour (`REPORT_NOTES`).

## Silence

When the line goes quiet (the counselor not speaking and the character not replying), the character checks in after about 8 seconds ("Hello? Are you there?"), again about 20 seconds later, and after about a minute of quiet in all says a short closing line and ends the call. The run still gets its log and report; its end reason is `roleplay_lab_silence`. The lines are fixed text, so no model is called; a roleplay may give its own (`SILENCE_LINES`). The watch stops counting while the call is paused, and its own check-ins do not restart it.

If one warm agent or the twist fails, the others still run and the report still updates.

## The standard mind and actor

Most characters need one appraisal prompt for the mind and one prompt for the actor, kept as files in the roleplay's package. The call loop fills them with the same values every time: the persona, the character's feelings, their private thought, what they will and won't talk about yet, and the shared speaking rules. A character with more to tell its actor (who it is pretending to be, how short its answers are, how hard it is pushing) adds its own values.

## Where it came from

Taken from Priya (LAB-001) when nine more roleplays needed the same loop: extracted, not invented.

## Lessons

### ING-026-L1

## Journal

Every revision tried, newest first, shipped or not (the revision journal, ING-025).

### ING-026-REV5 · 1.4.0 · shipped

### ING-026-REV4 · 1.3.0 · shipped

### ING-026-REV3 · 1.2.0 · shipped

### ING-026-REV2 · 1.1.0 · kept

### ING-026-REV1 · 1.0.0 · unmeasured
