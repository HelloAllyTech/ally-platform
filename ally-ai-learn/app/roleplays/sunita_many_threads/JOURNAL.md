# Journal: LAB-008, Sunita, many threads at once

Every revision Claude Code has tried on Sunita, newest first, shipped or not (the revision journal, ING-025). An entry says what was tried, the runs, feedback and numbers that led to it, what should move and by how much, what the runs then showed (`lab_compare_versions`), and what it taught.

Read this before changing Sunita, together with the Lessons of the ingredients she uses and the cookbook (ING-017). Settle any `shipped` entry whose version now has enough runs before trying something new, and never repeat a revision that was reverted or abandoned without a new reason. The `roleplay-lab` skill has the steps.

## LAB-008-REV6 · 0.2.4 · shipped

- **Tried:** A patch with no change to the story: the skill observer runs on a stronger model (ING-002 2.4.0 and ING-026 1.4.0, see ING-002-REV7), and asking how someone copes counts only as an open question (ING-001 2.3.0).
- **Because:** On the mini model the observer either missed real harm or put false unhelpful labels on good turns, depending on its prompt; after round 2, 7 cases failed and 4 roleplays were under the scorecard's bar.
- **Expected:** Every case passes; the good listener clears the bar.
- **Result:** Cases: 18 of 18 pass. Scorecard version 3: skill gap 65, passes the bar (listener 100, fixer 35, rusher 25, judge 25).
- **Learned:** Nothing yet.

## LAB-008-REV5 · 0.2.3 · shipped

- **Tried:** A patch with no change to the story. New pins on the micro skills (ING-001 2.2.0: examples for playing down feelings and put-on feelings; finding better coping options asks for the person's own ideas; an unhelpful suggestion is one that would not help or could do harm) and the skill observer (ING-002 2.3.0: labels every unhelpful behaviour a turn's words do; saying back what someone wants does nothing about it; advice alone does nothing with the person); release scorecard version 3, five calls per player (ING-037 1.2.0).
- **Because:** The observer missed real unhelpful lines after ING-002-REV5 (LAB-001-T11, LAB-003-T02 and T09), and with fewer unhelpful labels, poor counselors soured the characters' minds less, so four "a fixer gets…" cases failed; the release scorecard measured with three calls swung by up to 25 points between measurements.
- **Expected:** Every case passes, the standard checks included; the release scorecard's gap moves less between measurements.
- **Result:** Cases: 17 of 18 pass (`TESTS.json`); failing: LAB-008-T04. Scorecard version 3 (five calls): skill gap 60, passes the bar (listener 85, fixer 25, rusher 25, judge 25).
- **Learned:** Nothing yet.

## LAB-008-REV4 · 0.2.2 · shipped

- **Tried:** A patch with no change to the story: new pins on the micro skills (ING-001 2.1.0, MS-03.U1 sharper, with an example) and the skill observer (ING-002 2.2.0: many turns show none of the listed behaviours, and every label needs the counselor's own words in that turn), and its release scorecard measured as version 2, where the good listener knows the focus skills (ING-037 1.1.0).
- **Because:** The shared skill observer put false labels on turns that did none of the listed behaviours (found on LAB-004, ING-002-REV5); this roleplay is re-measured on the fixed observer and the version 2 scorecard.
- **Expected:** Every case keeps passing; the good listener clears the skill gap where the roleplay responds to the skills.
- **Result:** Cases: 17 of 18 pass (`TESTS.json`); failing: LAB-008-T11. Scorecard version 2: skill gap 75 (passes the 25-point bar; listener 100, fixer 25, rusher 25, judge 25). A measurement on the next, reverted observer change gave 75, so a single three-call measurement can move by that much. The failing case is about how the character answers a poor counselor and passed on master; the likely cause, not yet checked, is that the observer now gives fewer unhelpful labels, so the character's mind sours less (ING-002-REV5).
- **Learned:** Nothing yet.

## LAB-008-REV3 · 0.2.1 · shipped

- **Tried:** A patch with no change to the story, for the release checks: new pins on the speaking guardrails (ING-009 1.3.0: stays in character when tested, follows the counselor into Hinglish, closes naturally), the call loop (ING-026 1.3.0: the silence watch, warm-lane turns in order) and the actor (ING-006 1.3.0); the seven standard checks (ING-036) join the cases; a cost-per-minute budget; the story stamp (`STORY.json`) and the release scorecard (`SCORECARD.json`, ING-037).
- **Because:** Before the first organization gets a Lab roleplay, every roleplay must pass the standard checks, show a skill gap and stay within enforced budgets.
- **Expected:** Every case, own and standard, passes; the rest of the call plays as before.
- **Result:** Cases: 18 of 18 pass, the seven standard checks included (`TESTS.json`). Skill gap 75.0 points (needs 25; closest poor player: the fixer): passes (`SCORECARD.json`). Waiting for runs to compare with the previous version.
- **Learned:** Nothing yet.

## LAB-008-REV2 · 0.2.0 · shipped

- **Tried:** Sunita now practises one micro skill, talking with the person (MS-02, from the ENACT-based library, ING-001 2.0.0), with no behaviour skipped. She has eleven test cases (`cases.py`, ING-028): one for each of the seven MS-02 behaviours a transcript can show, a second summing-up case (picking out the thread she keeps coming back to opens Riya's leaving), the safety question, a listener's whole call and a fixer's. The report gives the counselor's MS-02 level from 1 to 4, what they showed and missed, each unhelpful moment with their words and a note in Sunita's terms, and a safety line by turn 8. Her focus now shows in the report as `focusOnOneThread`, because the report's `focus` is the counselor's focus skills. The old report rules are gone. Her mind now hears a calm, direct question about her safety as an open question (`curious_open`), so asking it never counts against the counselor. After the case runs, her persona says what she does with youngsters' slang ("vibe", "no cap"): she does not follow it, never talks like that, and asks what they mean or laughs it off politely before going back to her worries; and how she brushes advice aside ("Yes, yes, I know, but...") and is straight on to the next worry without discussing it. Her mind prompt says a kind word followed by what she should do is still advice. When the counselor picks out one thread, her persona and her scattered ramble now have her start with that one and stay on it a little before the next worry slips in. Two expectations were reworded to their essential reaction: LAB-008-T01 asks for her jumping between more than one of her worries, not for leaving one unfinished, and LAB-008-T05 says plainly that drifting to Riya's packing is fine (only saying she will miss Riya is not). For the Lab's call screen: a `brief` for the join screen and the call's overview; a studio portrait (`portrait.webp`); its own default voice, Google Chirp 3 HD en-IN Sulafat (warm, for a chatty teacher of 44; was Zephyr), no other roleplay's; a "Facts that never change" part in the persona (ING-004 1.1.0), taken from its own text; the new speaking rules (ING-009 1.2.0), the reply time limit (ING-006 1.2.0) and the live coach (ING-029 1.0.0, through the call loop 1.2.0), so a counselor turn can now make four model calls.
- **Because:** Every roleplay now exists to practise named micro skills from ENACT, with known helpful and unhelpful behaviours, and must pass test cases for each of them before it ships. The second case run passed 9 of 11: LAB-008-T04 failed 0/5 (she understood and mirrored the slang, "Yes! Exactly!", instead of being puzzled); LAB-008-T01 failed 3/5 (the judge read the list of worries as a checklist, and wanted one left unfinished, though she jumped between two); LAB-008-T05 passed only 4/5 because the judge took her mention of Riya's packing as breaking "does not say she will miss Riya"; LAB-008-T11 passed only 4/5 and fell to 3/5 on a rerun (one run ended with focus above where it started, and in another she stopped to discuss the fixer's advice). In the first full run after those fixes LAB-008-T06 fell to 3/5: picked out, the packing thread lost to the scattered ramble's "jump between at least two topics", and she went straight on to the inspection and Mahesh. Sunita brings many threads at once, so she is the place to practise summing up and checking what was understood: they are what slow her down, while leading questions, blame and words that do not suit her scatter her.
- **Expected:** Every case passes at least 4 of 5 runs, and the safety case all 5. Summing up, checking understanding, open questions and invitations raise her focus; leading questions, blame and unsuitable words leave it flat or lower. Summing up the one thread at focus 0.32 opens Riya's leaving, and checking understanding at 0.62 opens her life lived for others.
- **Result:** All 11 cases pass on the run after the skill observer was fixed (ING-002-REV4): T04 and T10 at 4/5, the rest 5/5, including the safety case (T09) (`TESTS.json`).
- **Learned:** Nothing yet.

## LAB-008-REV1 · 0.1.0 · shipped

- **Tried:** First version: a teacher in Jaipur who rambles across four topics, on the call loop (ING-026), with focus as the gate feeling instead of trust, focus, overwhelm and sadness, two secrets at focus 0.40 and 0.70, and one twist: a ramble value worked out in code from her focus, so the actor jumps between two topics at a time while she is scattered, keeps to one with a side road while she slows down, and stays with one thing, with silences, once she is focused.
- **Because:** The Lab needed a caller who does not hold back but scatters, so the skill is picking out one thread: reflections and open questions on one thread bring her back to it, while closed questions and advice add to the pile. Built with the create-roleplay skill, in Arjun's shape; the Lessons of the cookbook, inner state, character actor, persona card and skills report all still said "None yet", so there was no lesson to follow.
- **Expected:** A listener hears about Riya by about turn 5 and about a life lived for others by about turn 9. Her replies touch two topics or more in most turns while she is "scattered", and one in most turns once she is "focused". Runs with many closed questions or early advice end "scattered", with no secret opened.
- **Result:** Waiting for runs: settle once 0.1.0 has 10 runs (`lab_roleplay_stats` LAB-008).
- **Learned:** Nothing yet.
