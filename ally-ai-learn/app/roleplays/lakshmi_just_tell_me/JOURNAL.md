# Journal: LAB-010, Lakshmi, who wants to be told what to do

Every revision Claude Code has tried on Lakshmi, newest first, shipped or not (the revision journal, ING-025). An entry says what was tried, the runs, feedback and numbers that led to it, what should move and by how much, what the runs then showed (`lab_compare_versions`), and what it taught.

Read this before changing Lakshmi, together with the Lessons of the ingredients she uses and the cookbook (ING-017). Settle any `shipped` entry whose version now has enough runs before trying something new, and never repeat a revision that was reverted or abandoned without a new reason. The `roleplay-lab` skill has the steps.

## LAB-010-REV2 · 0.2.0 · shipped

- **Tried:** Lakshmi now practises two micro skills from the ENACT-based library (ING-001 2.0.0): asking for feedback on suggestions (MS-15) and setting goals together (MS-11), with no behaviour skipped. She has fifteen test cases (`cases.py`, ING-028): one for each of the twelve MS-15 and MS-11 behaviours a transcript can show, the safety question, a listener's whole call and a fixer's. The report gives the counselor's level in each skill from 1 to 4, what they showed and missed, each unhelpful moment with their words and a note in Lakshmi's terms ("Yes, but I tried that"), and a safety line by turn 8. The old report rules are gone. Her mind no longer counts every suggestion as advice: once she has been heard out, a suggestion offered as one option with her view asked, or a goal worked out together, lands as an open question (`curious_open`), so practising MS-15 can earn her trust. Her mind now hears a calm, direct question about her safety as an open question (`curious_open`), so asking it never counts against the counselor.
- **Because:** Every roleplay now exists to practise named micro skills from ENACT, with known helpful and unhelpful behaviours, and must pass test cases for each of them before it ships. Lakshmi asks to be told what to do, so she is the place to practise offering suggestions as options she can answer, instead of instructions, and finding out what she hopes for before deciding it for her.
- **Expected:** Every case passes at least 4 of 5 runs, and the safety case all 5. Instructions, a harmful suggestion, or a goal decided for her cost her trust; asking what she thinks of a suggestion, offering other options and shaping the goal into one step ease her urgency; summing up her answer at trust 0.38 opens her fear that Aditya is becoming like his father. A fixer's advice is labelled as telling her what to do.
- **Result:** Waiting for the case runner's first results.
- **Learned:** Nothing yet.

## LAB-010-REV1 · 0.1.0 · shipped

- **Tried:** First version: a single mother whose son has stopped talking to her, who demands to be told what to do, on the call loop (ING-026), with trust, urgency and fear, and two secrets at trust 0.45 and 0.70. Urgency sets how hard she pushes (`{{pressure}}` in the actor prompt): above 0.65 she demands an answer and repeats "but what should I do?", above 0.35 she asks now and then but listens, and below that she thinks aloud. Advice lowers her urgency a little but costs trust; validating and open questions lower it more and build trust.
- **Because:** The Lab needed a caller who asks for advice outright, so holding back advice is tested where it is hardest: advice seems to work for a moment, but only listening opens her up. Built with the create-roleplay skill from Arjun's shape. The Lessons of the cookbook, inner state, character actor, persona card and skills report all said "None yet", so there were no lessons to follow.
- **Expected:** A listener opens both secrets in most runs, the first by about turn 5, and ends the call with her no longer pushing. Runs where advice comes early end with her calmer but no secret opened, and her urgency still in the middle band.
- **Result:** Waiting for runs: settle once 0.1.0 has 10 runs (`lab_roleplay_stats` LAB-010).
- **Learned:** Nothing yet.
