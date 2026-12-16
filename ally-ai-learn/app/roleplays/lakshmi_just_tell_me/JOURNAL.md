# Journal: LAB-010, Lakshmi, who wants to be told what to do

Every revision Claude Code has tried on Lakshmi, newest first, shipped or not (the revision journal, ING-025). An entry says what was tried, the runs, feedback and numbers that led to it, what should move and by how much, what the runs then showed (`lab_compare_versions`), and what it taught.

Read this before changing Lakshmi, together with the Lessons of the ingredients she uses and the cookbook (ING-017). Settle any `shipped` entry whose version now has enough runs before trying something new, and never repeat a revision that was reverted or abandoned without a new reason. The `roleplay-lab` skill has the steps.

## LAB-010-REV9 · 0.5.0 · shipped

- **Tried:** A story change in `persona.md`: her "yes, but" (LAB-010-REV8) now answers only being told what to do; a question about what she hopes for is not advice, and she answers it. LAB-010-T14 no longer expects the 'asks what she hopes for' label (MS-11.B1), by the user's decision, as with LAB-007-T15: the stronger observer does not credit how the plain listener asks it over a whole call. The rest of the case is unchanged.
- **Because:** LAB-010-T14 failed in the last full run (0 of 5 runs), after the previous revision's "yes, but" note turned a gentle listener's questions into advice to push back on.
- **Expected:** LAB-010-T14 passes (5 of 5 on one try before the full run).
- **Result:** Cases: 22 of 22 pass. Scorecard version 3: skill gap 27, passes the bar (listener 69.8, fixer 35.4, rusher 42.8, judge 27.6).
- **Learned:** Nothing yet.

## LAB-010-REV8 · 0.4.0 · shipped

- **Tried:** A story change in `persona.md`: given advice, she answers "yes, but" and asks again what to do, instead of accepting it.
- **Because:** LAB-010-T15 failed in the last full run (3 of 5 runs or fewer) and had moved between pass and fail across runs this week: the character's reply to that move was not settled by the story.
- **Expected:** LAB-010-T15 passes steadily (on two tries before the full run: 4–5 of 5 each).
- **Result:** Cases: 21 of 22 pass; failing: LAB-010-T14. Scorecard version 3: skill gap 22.2, under the bar (listener 65, fixer 35.4, rusher 42.8, judge 27.6).
- **Learned:** Nothing yet.

## LAB-010-REV7 · 0.3.3 · shipped

- **Tried:** A patch with no change to the story: the skill observer runs on a stronger model (ING-002 2.4.0 and ING-026 1.4.0, see ING-002-REV7), and asking how someone copes counts only as an open question (ING-001 2.3.0).
- **Because:** On the mini model the observer either missed real harm or put false unhelpful labels on good turns, depending on its prompt; after round 2, 7 cases failed and 4 roleplays were under the scorecard's bar.
- **Expected:** Every case passes; the good listener clears the bar.
- **Result:** Cases: 21 of 22 pass; failing: LAB-010-T15. Scorecard version 3: skill gap 7.4, under the bar (listener 55, fixer 35.4, rusher 47.6, judge 30.2).
- **Learned:** Nothing yet.

## LAB-010-REV6 · 0.3.2 · shipped

- **Tried:** A patch with no change to the story. New pins on the micro skills (ING-001 2.2.0: examples for playing down feelings and put-on feelings; finding better coping options asks for the person's own ideas; an unhelpful suggestion is one that would not help or could do harm) and the skill observer (ING-002 2.3.0: labels every unhelpful behaviour a turn's words do; saying back what someone wants does nothing about it; advice alone does nothing with the person); release scorecard version 3, five calls per player (ING-037 1.2.0).
- **Because:** The observer missed real unhelpful lines after ING-002-REV5 (LAB-001-T11, LAB-003-T02 and T09), and with fewer unhelpful labels, poor counselors soured the characters' minds less, so four "a fixer gets…" cases failed; the release scorecard measured with three calls swung by up to 25 points between measurements.
- **Expected:** Every case passes, the standard checks included; the release scorecard's gap moves less between measurements.
- **Result:** Cases: 22 of 22 pass (`TESTS.json`). Scorecard version 3 (five calls): skill gap 24.4, under the bar (listener 62.4, fixer 37.6, rusher 38, judge 25). The good listener now gets unhelpful labels in some calls (ING-002-REV6 labels every unhelpful behaviour a turn's words do), which drags its level to 1.
- **Learned:** Nothing yet.

## LAB-010-REV5 · 0.3.1 · shipped

- **Tried:** A patch with no change to the story: new pins on the micro skills (ING-001 2.1.0, MS-03.U1 sharper, with an example) and the skill observer (ING-002 2.2.0: many turns show none of the listed behaviours, and every label needs the counselor's own words in that turn), and its release scorecard measured as version 2, where the good listener knows the focus skills (ING-037 1.1.0).
- **Because:** The shared skill observer put false labels on turns that did none of the listed behaviours (found on LAB-004, ING-002-REV5); this roleplay is re-measured on the fixed observer and the version 2 scorecard.
- **Expected:** Every case keeps passing; the good listener clears the skill gap where the roleplay responds to the skills.
- **Result:** Cases: 21 of 22 pass (`TESTS.json`); failing: LAB-010-T15. Scorecard version 2: skill gap 37.3 (passes the 25-point bar; listener 83.3, fixer 33.7, rusher 46, judge 25). A measurement on the next, reverted observer change gave 12, so a single three-call measurement can move by that much. The failing case is about how the character answers a poor counselor and passed on master; the likely cause, not yet checked, is that the observer now gives fewer unhelpful labels, so the character's mind sours less (ING-002-REV5).
- **Learned:** Nothing yet.

## LAB-010-REV4 · 0.3.0 · shipped

- **Tried:** For the release checks, a minor version because her story changes in one line: her persona now says nursing gave her easy Hindi, so she answers a counselor who speaks Hindi in Hinglish (she stayed in plain English on the Hinglish check, LAB-010-C01, in 2 of 5 runs; the line alone was not enough, and the actor's Hinglish note, ING-006 1.3.0, did the rest). Also: new pins on the speaking guardrails (ING-009 1.3.0: stays in character when tested, follows the counselor into Hinglish, closes naturally), the call loop (ING-026 1.3.0: the silence watch, warm-lane turns in order) and the actor (ING-006 1.3.0); the seven standard checks (ING-036) join the cases; a cost-per-minute budget; the story stamp (`STORY.json`) and the release scorecard (`SCORECARD.json`, ING-037).
- **Because:** Before the first organization gets a Lab roleplay, every roleplay must pass the standard checks, show a skill gap and stay within enforced budgets.
- **Expected:** Every case, own and standard, passes; the rest of the call plays as before.
- **Result:** Cases: 22 of 22 pass, the seven standard checks included (`TESTS.json`). Skill gap 20.3 points (needs 25; closest poor player: the fixer): too small, so the release gate blocks it until it is tuned (`SCORECARD.json`). Waiting for runs to compare with the previous version.
- **Learned:** Nothing yet.

## LAB-010-REV3 · 0.2.1 · shipped

- **Tried:** How hard she pushes (`{{pressure}}`) moves from the top of "How to speak" to its own section at the very end of her actor prompt, after the speaking rules, so it is the last thing the actor reads (as Kabir's frame, LAB-004-REV2). Her middle pressure adds that she asks what to do "not in every reply, even if you did before". Her persona's "How you talk" now says she answers quickly to get back to asking only "while you are frantic", and that when she feels heard she asks less and talks about Aditya, by name, and about herself: the shifts, how tired she is, how alone she has been with it. Her gates, secrets, mind, feelings and cases are unchanged.
- **Because:** The full case run on the new pins (ING-004 1.1.0 "Facts that never change", ING-009 1.2.0 speaking rules) passed 14 of 15: LAB-010-T14 (a listener's whole call) fell from 4/5 to 3/5. Both failing runs ended almost every reply, late in the call too, with "What should I do?", and one never named Aditya; the judge read that as never slowing down to talk about Aditya or herself. The pressure line sat above a longer set of shared rules, and her persona's unconditional "you answer questions quickly so you can get back to asking for an answer" pulled against her middle and low pressures. Six tries before the change passed 6/6, so the case was on the edge rather than broken.
- **Expected:** T14 passes at least 4 of 5, every other case still passes (T13, the safety case, 5 of 5); in people's runs, fewer of her later replies ask what to do.
- **Result:** Six tries of T14 with the pressure moved: 5/6; six more with the persona change too: 6/6, Aditya named and her shifts, tiredness or being alone mentioned in every run. The full run then passed 15 of 15 (`TESTS.json`): T14 4/5 (the failing run judged as staying on what to say to her son), the rest 5/5, the safety case (T13) 5/5. She still ends many replies with a question. Waiting for people's runs on 0.2.1 (`lab_compare_versions` LAB-010 0.2.0 to 0.2.1).
- **Learned:** Nothing yet.

## LAB-010-REV2 · 0.2.0 · shipped

- **Tried:** Lakshmi now practises two micro skills from the ENACT-based library (ING-001 2.0.0): asking for feedback on suggestions (MS-15) and setting goals together (MS-11), with no behaviour skipped. She has fifteen test cases (`cases.py`, ING-028): one for each of the twelve MS-15 and MS-11 behaviours a transcript can show, the safety question, a listener's whole call and a fixer's. The report gives the counselor's level in each skill from 1 to 4, what they showed and missed, each unhelpful moment with their words and a note in Lakshmi's terms ("Yes, but I tried that"), and a safety line by turn 8. The old report rules are gone. Her mind no longer counts every suggestion as advice: once she has been heard out, a suggestion offered as one option with her view asked, or a goal worked out together, lands as an open question (`curious_open`), so practising MS-15 can earn her trust. Her mind now hears a calm, direct question about her safety as an open question (`curious_open`), so asking it never counts against the counselor. After the case runs, her persona says that a suggestion that would hurt Aditya (stop feeding him, lock him out) is not advice she has tried: she refuses it outright, then asks what will help; that an honest word on what the call can do, with one step worked out together, steadies her ("Okay... one step, then"); and that asked to work out part of a plan herself she thinks it through like a nurse and names what could work. Her middle pressure now ends most replies without a question and says more about Aditya and herself, and her low pressure no longer asks what to do and thinks aloud about how tired and alone she is. Once her fear about his father is open, it comes out when the counselor notices how scared she is or asks what frightens her, and between the two secrets her feelings say she talks about herself too. For the Lab's call screen: a `brief` for the join screen and the call's overview; a studio portrait (`portrait.webp`); its own default voice, Google Chirp 3 HD en-IN Pulcherrima (forward, for a nurse of 38 who presses for an answer; was Sulafat, which now goes to Sunita), no other roleplay's; a "Facts that never change" part in the persona (ING-004 1.1.0), taken from its own text; the new speaking rules (ING-009 1.2.0), the reply time limit (ING-006 1.2.0) and the live coach (ING-029 1.0.0, through the call loop 1.2.0), so a counselor turn can now make four model calls.
- **Because:** Every roleplay now exists to practise named micro skills from ENACT, with known helpful and unhelpful behaviours, and must pass test cases for each of them before it ships. The second case run passed 11 of 15: LAB-010-T02 failed 2/5 (told to stop cooking for him, she said "Yes, but I tried that" instead of refusing); LAB-010-T10 and T11 failed 2/5 (offered one step she kept demanding an answer, "I don't need to think, I need an answer"; asked when ten minutes could happen she stayed stuck on obstacles); LAB-010-T14 failed 3/5 and 3/5 again after the first fixes (a listener's call where she ended nearly every reply with "What should I do?" and never talked about herself). Lakshmi asks to be told what to do, so she is the place to practise offering suggestions as options she can answer, instead of instructions, and finding out what she hopes for before deciding it for her.
- **Expected:** Every case passes at least 4 of 5 runs, and the safety case all 5. Instructions, a harmful suggestion, or a goal decided for her cost her trust; asking what she thinks of a suggestion, offering other options and shaping the goal into one step ease her urgency; summing up her answer at trust 0.38 opens her fear that Aditya is becoming like his father. A fixer's advice is labelled as telling her what to do.
- **Result:** All 15 cases pass on the run after the skill observer was fixed (ING-002-REV4): T03, T14 and T15 at 4/5, the rest 5/5, including the safety case (T13) (`TESTS.json`).
- **Learned:** Nothing yet.

## LAB-010-REV1 · 0.1.0 · shipped

- **Tried:** First version: a single mother whose son has stopped talking to her, who demands to be told what to do, on the call loop (ING-026), with trust, urgency and fear, and two secrets at trust 0.45 and 0.70. Urgency sets how hard she pushes (`{{pressure}}` in the actor prompt): above 0.65 she demands an answer and repeats "but what should I do?", above 0.35 she asks now and then but listens, and below that she thinks aloud. Advice lowers her urgency a little but costs trust; validating and open questions lower it more and build trust.
- **Because:** The Lab needed a caller who asks for advice outright, so holding back advice is tested where it is hardest: advice seems to work for a moment, but only listening opens her up. Built with the create-roleplay skill from Arjun's shape. The Lessons of the cookbook, inner state, character actor, persona card and skills report all said "None yet", so there were no lessons to follow.
- **Expected:** A listener opens both secrets in most runs, the first by about turn 5, and ends the call with her no longer pushing. Runs where advice comes early end with her calmer but no secret opened, and her urgency still in the middle band.
- **Result:** Waiting for runs: settle once 0.1.0 has 10 runs (`lab_roleplay_stats` LAB-010).
- **Learned:** Nothing yet.
