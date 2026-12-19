AI counselors that play a roleplay by text. Each practice player is a synthetic learner (ING-013) that speaks: the same name and style, and the same pattern of landings, turn by turn. A model writes each counselor line, and the whole roleplay runs for real: its mind, its skill observer, its actor and its report. The reply time limit and the live coach are off.

## What a practice run is

A roleplay played with an AI counselor instead of a person, and text instead of a voice. It has the conversation, every agent's activity and the report, like a voice run. Its signals add `practice`: what the player meant each turn to do, how the character's mind judged it, and how often the two agree (`agreement`). The player only knows what is said on the call, like a real counselor: never the persona, the feelings or the secrets.

## What it is for

- **Whole-call test cases.** A roleplay's played test cases (ING-028) are practice runs: a listener should open a secret, a fixer should never hear one.
- **The mind's judgement.** The player means its line to land one way; the mind says how it landed. Low agreement on one landing (a reflection judged as neutral, say) shows where the mind's prompt is unclear.
- **Trying a change.** Claude Code plays the working copy with `poetry run python -m app.core.roleplay_lab.practice LAB-002 --player listener --player fixer` and reads the conversations in the terminal.

Practice runs are run from an engineer's machine: nothing is saved, and nothing is sent to ally-be. Each counselor line is one model call under the AI task `roleplay-lab-practice`; the character's own calls keep their usual tasks.

What it is not good for: judging how real people play a roleplay, or how hard it is. The players follow a fixed pattern, and they are models talking to a model.

## Lessons

None yet.


## Journal

Every revision tried, newest first, shipped or not (the revision journal, ING-025).

### ING-027-REV6 · 1.4.1 · shipped

### ING-027-REV5 · 1.4.0 · shipped

### ING-027-REV4 · 1.3.0 · shipped

### ING-027-REV3 · 1.2.0 · shipped

### ING-027-REV2 · 1.1.0 · unmeasured

### ING-027-REV1 · 1.0.0 · unmeasured
