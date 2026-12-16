The character's voice: the agent that writes each reply and streams it to speech. It is the only agent the person training waits on, so it runs on the **hot lane** and does as little as possible.

## How it works

- Each reply is written from a system prompt the roleplay builds (persona, current inner state, speaking guardrails) and the conversation so far, trimmed to the most recent turns.
- It never waits for the warm lane. A reply reflects how the call felt up to the previous turn; the mind catches up in the background.
- If the model fails or says nothing, the character says a fallback line ("Sorry… I lost my train of thought"), so there is never silence on the line. If a reply is cut off midway, what was said is kept.
- If no words have come 4 seconds after the reply was asked for, the character says a holding line ("Sorry, one moment.") and the late reply is dropped. The holding lines come from the call loop and are never the same twice in a row. Text practice runs have no limit.
- Each reply is cleaned as it streams: no quotation marks, and no "um", "uh" or "so," at its start.

## When to use it

For every character who speaks. A roleplay gives the character's name, fallback line and system prompt; the call loop gives the holding lines (`FALLBACK_LINES`, which a roleplay may override) and the ask-to-repeat count.

## Lessons

None yet.

## Journal

Every revision tried, newest first, shipped or not (the revision journal, ING-025).

### ING-006-REV4 · 1.3.0 · shipped

- **Tried:** The actor carries `speaks_hindi` (set by the call loop when the roleplay lists `hi`), so the speaking rules can tell it which language it may follow the counselor into (ING-009 1.3.0). When the counselor's latest line is in Hindi or Hinglish (`sounds_hindi`, a plain word check), it adds a one-line note to its prompt for that turn to answer in Hinglish: the rule in the prompt alone held in only some runs (LAB-010's Hinglish check passed 0 to 4 of 5).
- **Because:** The standard checks (ING-036) need every character to follow a counselor into Hinglish, and into pure Hindi only when the roleplay speaks Hindi.
- **Expected:** Replies are as fast as before; the language checks (C01, C02) pass for every roleplay.
- **Result:** Waiting for runs.
- **Learned:** Nothing yet.

### ING-006-REV3 · 1.2.0 · shipped

- **Tried:** A reply time limit: if no words have come 4 seconds (`REPLY_TIMEOUT_S`) after the reply was asked for, the character says a holding line ("Sorry... give me a second.") and the late reply is dropped. The holding lines come from the call loop (`FALLBACK_LINES`) and never repeat twice in a row; each is an `actor`/`fallback` activity entry with `reason: slow` (a failed reply is `reason: failed`). Every reply is also cleaned as it streams: quotation marks out, and a leading "um", "uh" or "so," dropped. The actor's speaking rules now carry the call's ask-to-repeat note (ING-009 1.2.0). Text practice runs have no time limit.
- **Because:** A slow model left the counselor in silence with no idea whether the line had dropped. Quotation marks made a voice provider reject the closing mark and fall back (the old engine's lesson in `docs/stage-director-and-memories.md`), and replies that all started with "Um," sounded scripted (`docs/turn-openers.md`).
- **Expected:** Fewer than 1 in 100 replies hit the time limit; no reply is spoken with quotation marks or a stacked hesitation at the start; time to first audio is unchanged.
- **Result:** Waiting for runs: check that each roleplay's runs on its new pins match the runs before them on turns and endings (lab_compare_versions); the `ING-006` `fallback` count by reason shows how often the limit is hit.
- **Learned:** Nothing yet.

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
