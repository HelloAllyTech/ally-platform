The character's voice: the agent that writes each reply and streams it to speech. It is the only agent the person training waits on, so it runs on the **hot lane** and does as little as possible.

## How it works

- Each reply is written from a system prompt the roleplay builds (persona, current inner state, speaking guardrails) and the conversation so far, trimmed to the most recent turns.
- It never waits for the warm lane. A reply reflects how the call felt up to the previous turn; the mind catches up in the background.
- If the model fails or says nothing, the character says a fallback line ("Sorry… I lost my train of thought"), so there is never silence on the line. If a reply is cut off midway, what was said is kept.

## When to use it

For every character who speaks. A roleplay gives the character's name, fallback line and system prompt.

## Changes

- **1.1.0** — Given the activity log, records every fallback line under ING-006, so replies that keep failing show up in a run's signals.
- **1.0.0** — First version, taken from Priya (LAB-001).
