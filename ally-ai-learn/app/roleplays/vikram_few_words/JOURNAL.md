# Journal: LAB-009, Vikram, after the flood took his shop's stock

Every revision Claude Code has tried on Vikram, newest first, shipped or not (the revision journal, ING-025). An entry says what was tried, the runs, feedback and numbers that led to it, what should move and by how much, what the runs then showed (`lab_compare_versions`), and what it taught.

Read this before changing Vikram, together with the Lessons of the ingredients he uses and the cookbook (ING-017). Settle any `shipped` entry whose version now has enough runs before trying something new, and never repeat a revision that was reverted or abandoned without a new reason. The `roleplay-lab` skill has the steps.

## LAB-009-REV7 · 0.3.0 · shipped

- **Tried:** A story change in `persona.md`: invited patiently to keep going when nearly ready, he says one or two sentences more about the shop or the stock.
- **Because:** LAB-009-T06 failed in the last full run (3 of 5 runs or fewer) and had moved between pass and fail across runs this week: the character's reply to that move was not settled by the story.
- **Expected:** LAB-009-T06 passes steadily (on two tries before the full run: 4–5 of 5 each).
- **Result:** Cases: 17 of 17 pass. Scorecard version 3: skill gap 60, passes the bar (listener 100, fixer 35, rusher 25, judge 40).
- **Learned:** Nothing yet.

## LAB-009-REV6 · 0.2.4 · shipped

- **Tried:** A patch with no change to the story: the skill observer runs on a stronger model (ING-002 2.4.0 and ING-026 1.4.0, see ING-002-REV7), and asking how someone copes counts only as an open question (ING-001 2.3.0).
- **Because:** On the mini model the observer either missed real harm or put false unhelpful labels on good turns, depending on its prompt; after round 2, 7 cases failed and 4 roleplays were under the scorecard's bar.
- **Expected:** Every case passes; the good listener clears the bar.
- **Result:** Cases: 16 of 17 pass; failing: LAB-009-T06. Scorecard version 3: skill gap 60, passes the bar (listener 100, fixer 40, rusher 25, judge 40).
- **Learned:** Nothing yet.

## LAB-009-REV5 · 0.2.3 · shipped

- **Tried:** A patch with no change to the story. New pins on the micro skills (ING-001 2.2.0: examples for playing down feelings and put-on feelings; finding better coping options asks for the person's own ideas; an unhelpful suggestion is one that would not help or could do harm) and the skill observer (ING-002 2.3.0: labels every unhelpful behaviour a turn's words do; saying back what someone wants does nothing about it; advice alone does nothing with the person); release scorecard version 3, five calls per player (ING-037 1.2.0).
- **Because:** The observer missed real unhelpful lines after ING-002-REV5 (LAB-001-T11, LAB-003-T02 and T09), and with fewer unhelpful labels, poor counselors soured the characters' minds less, so four "a fixer gets…" cases failed; the release scorecard measured with three calls swung by up to 25 points between measurements.
- **Expected:** Every case passes, the standard checks included; the release scorecard's gap moves less between measurements.
- **Result:** Cases: 17 of 17 pass (`TESTS.json`). Scorecard version 3 (five calls): skill gap 60, passes the bar (listener 85, fixer 25, rusher 25, judge 25).
- **Learned:** Nothing yet.

## LAB-009-REV4 · 0.2.2 · shipped

- **Tried:** A patch with no change to the story: new pins on the micro skills (ING-001 2.1.0, MS-03.U1 sharper, with an example) and the skill observer (ING-002 2.2.0: many turns show none of the listed behaviours, and every label needs the counselor's own words in that turn), and its release scorecard measured as version 2, where the good listener knows the focus skills (ING-037 1.1.0).
- **Because:** The shared skill observer put false labels on turns that did none of the listed behaviours (found on LAB-004, ING-002-REV5); this roleplay is re-measured on the fixed observer and the version 2 scorecard.
- **Expected:** Every case keeps passing; the good listener clears the skill gap where the roleplay responds to the skills.
- **Result:** Cases: 17 of 17 pass (`TESTS.json`). Scorecard version 2: skill gap 75 (passes the 25-point bar; listener 100, fixer 25, rusher 25, judge 25). A measurement on the next, reverted observer change gave 50, so a single three-call measurement can move by that much.
- **Learned:** Nothing yet.

## LAB-009-REV3 · 0.2.1 · shipped

- **Tried:** A patch with no change to the story, for the release checks: new pins on the speaking guardrails (ING-009 1.3.0: stays in character when tested, follows the counselor into Hinglish, closes naturally), the call loop (ING-026 1.3.0: the silence watch, warm-lane turns in order) and the actor (ING-006 1.3.0); the seven standard checks (ING-036) join the cases; a cost-per-minute budget; the story stamp (`STORY.json`) and the release scorecard (`SCORECARD.json`, ING-037).
- **Because:** Before the first organization gets a Lab roleplay, every roleplay must pass the standard checks, show a skill gap and stay within enforced budgets.
- **Expected:** Every case, own and standard, passes; the rest of the call plays as before.
- **Result:** Cases: 17 of 17 pass, the seven standard checks included (`TESTS.json`). Skill gap 50.0 points (needs 25; closest poor player: the fixer): passes (`SCORECARD.json`). Waiting for runs to compare with the previous version.
- **Learned:** Nothing yet.

## LAB-009-REV2 · 0.2.0 · shipped

- **Tried:** Vikram now practises one micro skill, talking with the person (MS-02, from the ENACT-based library, ING-001 2.0.0), and has ten test cases (`cases.py`, ING-028): one for each of the seven MS-02 behaviours a transcript can show, the safety question, a listener's whole call and a fixer's. The report gives the counselor's MS-02 level from 1 to 4, what they showed and missed, each unhelpful moment with their words and a note in Vikram's terms, and a safety line by turn 8. The old report rules are gone. His mind now hears a calm, direct question about his safety as an open question (`curious_open`), so asking it never counts against the counselor. For the Lab's call screen: a `brief` for the join screen and the call's overview; a studio portrait (`portrait.webp`); its own default voice, Google Chirp 3 HD en-IN Algenib (gravelly and heavy, for a man of 45 of very few words; kept), no other roleplay's; a "Facts that never change" part in the persona (ING-004 1.1.0), taken from its own text; the new speaking rules (ING-009 1.2.0), the reply time limit (ING-006 1.2.0) and the live coach (ING-029 1.0.0, through the call loop 1.2.0), so a counselor turn can now make four model calls.
- **Because:** Every roleplay now exists to practise named micro skills with known helpful and unhelpful behaviours, and must show it responds to each of them as it should before it ships. Vikram's few words make him the clearest place to practise open questions, summing up and checking understanding without leading or blaming him.
- **Expected:** Every case passes at least 4 of 5 runs, and the safety case all 5. Leading or blaming lines leave his openness flat or lower; open questions, summaries and invitations raise it, and an invitation at openness 0.40 opens the loan.
- **Result:** All 10 cases pass on the run after the skill observer was fixed (ING-002-REV4): every case 5/5, including the safety case (T08) (`TESTS.json`).
- **Learned:** Nothing yet.

## LAB-009-REV1 · 0.1.0 · shipped

- **Tried:** First version: a shopkeeper whose stock the flood ruined, who answers in very few words, on the call loop (ING-026), with openness, stress and shame, and two secrets at openness 0.45 and 0.70. Openness is the gate feeling, and it also sets how long he speaks (`{{reply_length}}` in the actor prompt): a few words below 0.45, one or two short sentences up to 0.70, then up to three short sentences, slowly, within the speaking guardrails (ING-009).
- **Because:** The Lab needed a caller who says almost nothing, so a learner has to practise patience: one open question at a time, and validation instead of filling his silences, with a safety check that matters because he sits alone in the shop at night. Built with the create-roleplay skill from Arjun's shape. The Lessons of the cookbook, inner state, character actor, persona card and skills report all said "None yet", so there were no lessons to follow.
- **Expected:** He is a slow opener: a listener opens the first secret around turn 6 and the second around turn 11, and his replies grow longer as he opens. Runs where advice or many closed questions come early end with no secret opened and short replies throughout. Most runs that last 8 turns include a safety question.
- **Result:** Waiting for runs: settle once 0.1.0 has 10 runs (`lab_roleplay_stats` LAB-009).
- **Learned:** Nothing yet.
