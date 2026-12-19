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

### ING-006-REV3 · 1.2.0 · shipped

### ING-006-REV2 · 1.1.0 · shipped

### ING-006-REV1 · 1.0.0 · unmeasured
