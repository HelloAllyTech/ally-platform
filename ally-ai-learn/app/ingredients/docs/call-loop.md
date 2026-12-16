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

### Give the warm lane a stronger model than the reply

- **Do:** Run the mind and the observer on `WARM_MODEL`, a stronger model than the actor's, at temperature 0. Keep the actor on its fast model.
- **Because:** On eight probe turns the actor's model labelled none right and the warm model 29 of 32; with it, the mind stopped reading a calm safety question or a check of understanding as closed. A stronger actor model was no better at the cases (38 of 56 against 37 of 56) and slower to its first word, which the caller hears.
- **From:** ING-026-REV2, LAB-001-REV5, LAB-009-REV2.
- **Seen in:** LAB-001 0.3.0 and LAB-009 0.2.0, and every roleplay's second case run.

## Journal

Every revision tried, newest first, shipped or not (the revision journal, ING-025).

### ING-026-REV5 · 1.4.0 · shipped

- **Tried:** The skill observer gets its own model setting, `OBSERVER_MODEL`, set to `gpt-5.4`; the mind stays on `WARM_MODEL` (`gpt-5.4-mini`). It has its own row in the AI task registry (`roleplay-lab-observer`).
- **Because:** See ING-002-REV7: on the mini model, no observer prompt both caught real harm and kept false unhelpful labels off good turns.
- **Expected:** Every case passes and every roleplay's good listener clears the scorecard. Each live counselor turn costs about $0.0026 more (about $0.008 a minute at three turns a minute), off the reply path, so no waiting.
- **Result:** See ING-002-REV7. The observer's median time per turn rose from about 1.0 s to 1.8 s, beside the reply; time to first audio is unchanged.
- **Learned:** Nothing yet.

### ING-026-REV4 · 1.3.0 · shipped

- **Tried:** A silence watch (`silence.py`): about 8 seconds of quiet and the character checks in, again about 20 seconds later, and after about a minute in all it says a short closing line and ends the call (`roleplay_lab_silence`), with its report; it stops counting while the call is paused and never restarts on its own check-ins. The warm lane now takes counselor turns one at a time, in order, so a quick second turn (after talking over the character) never overtakes the first in the mind. The actor learns whether the roleplay lists `hi`.
- **Because:** Standard checks (ING-036): a quiet line must not hang forever, and interruptions must leave no lost, doubled or stale turn.
- **Expected:** No change to reply time (nothing new on the reply path); Lab runs show `session.silence` events and a few `roleplay_lab_silence` endings.
- **Result:** Waiting for runs.
- **Learned:** Nothing yet.

### ING-026-REV3 · 1.2.0 · shipped

- **Tried:** Runs the live coach (ING-029) last in the warm lane, after the report, with the observer's labels for the turn; gives the actor its holding lines (`FALLBACK_LINES`, three defaults a roleplay may override) and counts the character's asks to repeat (ING-009 1.2.0). While the call is paused, a counselor turn reaches no warm agent: not the mind, the observer, the twist or the coach.
- **Because:** The Lab's call screen shows a coach beside the call and lets the counselor pause; the reply time limit (ING-006 1.2.0) and the ask-to-repeat limit each need a value only the call has.
- **Expected:** The report and the reply are as fast as before; a paused call's turns change nothing.
- **Result:** Waiting for runs: check that each roleplay's runs on its new pins match the runs before them on turns and endings (lab_compare_versions).
- **Learned:** Nothing yet.

### ING-026-REV2 · 1.1.0 · kept

- **Tried:** Builds the skill observer and the report from the manifest's focus skills, so a roleplay no longer writes either; adds `ABOUT` and `REPORT_NOTES`, and publishes the `focus` signal with each report. The mind and the observer now use `WARM_MODEL` (gpt-5.4-mini) instead of the actor's model.
- **Because:** Ten roleplays each built the same observer and report by hand; with focus skills there is one right way to do it. On the first run of the test cases (ING-028), the actor's model (gpt-4o-mini) read a calm safety question and checking understanding as closed questions, and mislabelled most behaviours: probed on eight such turns, it labelled none right and gpt-5.4-mini 29 of 32. The mind and observer run beside the reply, so a stronger model costs no waiting.
- **Expected:** Every roleplay's report gives levels for its focus skills, and the test cases that failed on a misread turn or a missing label pass in at least 4 of 5 runs.
- **Result:** Kept. The second run, the first with it, passed 116 of 158 cases (the first 104), and the mind's misreads of safety questions and of checking understanding were gone. Missing labels went on failing cases until the observer stopped throwing away a whole answer for one wrong id (ING-002-REV4); after that, every case of all ten roleplays passes.
- **Learned:** The warm lane can afford a stronger model than the hot path: it runs beside the reply, so no one waits for it.

### ING-026-REV1 · 1.0.0 · unmeasured

- **Tried:** First version, taken from Priya's own loop, with a prompt-driven mind and actor. Priya (LAB-001 0.2.2) and the nine new roleplays (LAB-002 to LAB-010) run on it.
- **Because:** Ten roleplays would otherwise carry ten copies of the same plumbing.
- **Expected:** Priya plays exactly as before (her tests are unchanged), and every new roleplay runs the same warm lane.
- **Result:** Unmeasured: it changes where code lives, not how a roleplay plays.
- **Learned:** Nothing yet.
