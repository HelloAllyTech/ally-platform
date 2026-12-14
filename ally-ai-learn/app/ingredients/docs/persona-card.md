Who the character is, written as prose in the second person ("You are Priya, 19…") in the roleplay's own `persona.md`. The prose is free, but five parts must each have a paragraph of their own, starting with its label, because the actor cannot play what was never written down.

## Why these five

- **How you talk:** without it, every character sounds like the model's default voice.
- **What helps you:** the behaviour the roleplay rewards, in the character's words.
- **What makes you pull back:** the mistakes the roleplay is built to catch.
- **If asked about your safety:** so a counselor who asks always gets a true and consistent answer. It should match the character's rung on the risk ladder (ING-010).
- **Facts that never change:** four to eight short lines (name, age, where they live, who they live with, work or study, when the call is), often as a list. The speaking rules (ING-009) tell the actor never to make up a fact beyond the persona and these lines, so a character asked twice gives the same answer. Never a secret: a fact here is one the character would say to anyone.

## How it is checked

A roleplay loads its persona through the card, which refuses a persona with a part missing. So an incomplete persona fails the roleplay's tests, not a session with a learner.

## Lessons

None yet.

## Journal

Every revision tried, newest first, shipped or not (the revision journal, ING-025).

### ING-004-REV2 · 1.1.0 · shipped

- **Tried:** A fifth part, **Facts that never change:**, four to eight short lines (name and age, where they live, who they live with, work or study, what day and time it is), usually as a list on the lines after the label. The card refuses a persona without it. Written for all ten roleplays from their own persona text, with no new facts and none of their secrets.
- **Because:** On calls, characters made up details nobody had written (a brother's name, a street, an exam date) and then changed them when asked again. The old engine's actor prompt (`app/prompts/system/main_agent_prompt_stage_director.txt`) keeps the facts it must never contradict in one place, and the new speaking rules (ING-009 1.2.0) point the actor at this part.
- **Expected:** Characters stop inventing or changing names, ages, places and times when a counselor asks; how they open up is unchanged.
- **Result:** Waiting for runs: check that each roleplay's runs on its new pins match the runs before them on turns and endings (lab_compare_versions), and read a sample for invented details.
- **Learned:** Nothing yet.

### ING-004-REV1 · 1.0.0 · unmeasured

- **Tried:** First version, taken from Priya (LAB-001).
- **Because:** Priya needed it, and the next roleplays will need the same thing.
- **Expected:** Priya plays as she did before it was shared.
- **Result:** Unmeasured: shipped before runs carried signals.
- **Learned:** Nothing yet.
